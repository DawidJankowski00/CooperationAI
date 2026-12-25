import { access, mkdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { z } from 'zod';
import { withFileLock, writeFileAtomic, type LockOptions } from '../tasks/files.js';

/** Environment variable that overrides the CooperationAI machine config directory. */
export const COOP_CONFIG_DIR_ENV = 'COOP_CONFIG_DIR';

export interface RegistryOptions {
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  homeDir?: string;
  lockOptions?: LockOptions;
}

export const registryProjectSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  path: z.string().min(1),
  addedAt: z.string().min(1),
  lastOpenedAt: z.string().min(1).optional(),
  /** Where new worktrees go on this machine; missing = next to the repository (CA-45). */
  worktreesDir: z.string().min(1).optional(),
});

export type RegistryProject = z.infer<typeof registryProjectSchema>;

export const registryFileSchema = z
  .object({
    version: z.literal(1).default(1),
    projects: z.array(registryProjectSchema).default([]),
    /** Where new worktrees of every project without its own folder go (CA-47). */
    worktreesDir: z.string().min(1).optional(),
  })
  .superRefine((data, ctx) => {
    const seen = new Set<string>();
    data.projects.forEach((project, index) => {
      if (seen.has(project.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['projects', index, 'id'],
          message: `Duplicate project id "${project.id}".`,
        });
      }
      seen.add(project.id);
    });
  });

export type RegistryFile = z.infer<typeof registryFileSchema>;

export type ProjectAvailability = 'ok' | 'missing' | 'uninitialized';

export interface RegisteredProjectStatus extends RegistryProject {
  availability: ProjectAvailability;
}

export interface RegisterProjectInput {
  path: string;
  name?: string;
  id?: string;
  now?: Date;
}

export class RegistryError extends Error {}

/**
 * Resolves the machine-level CooperationAI config directory.
 *
 * Priority:
 * 1. `COOP_CONFIG_DIR` environment variable (always honoured, used by tests and custom setups)
 * 2. Windows (`win32`): `%APPDATA%\CooperationAI` (or `<home>\AppData\Roaming\CooperationAI`)
 * 3. Other platforms: `$XDG_CONFIG_HOME/cooperationai` (or `<home>/.config/cooperationai`)
 */
export function getConfigDir(options: RegistryOptions = {}): string {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const home = options.homeDir ?? homedir();

  const override = env[COOP_CONFIG_DIR_ENV]?.trim();
  if (override) return resolve(override);

  if (platform === 'win32') {
    const appData = env['APPDATA']?.trim();
    return join(appData || join(home, 'AppData', 'Roaming'), 'CooperationAI');
  }

  const xdg = env['XDG_CONFIG_HOME']?.trim();
  return join(xdg || join(home, '.config'), 'cooperationai');
}

/** Path to the machine registry file (`projects.json`). */
export function getRegistryPath(options: RegistryOptions = {}): string {
  return join(getConfigDir(options), 'projects.json');
}

function normalizePathKey(projectPath: string, platform: NodeJS.Platform): string {
  const resolved = resolve(projectPath);
  return platform === 'win32' ? resolved.toLowerCase() : resolved;
}

/** The key two paths of the same project folder share (case-insensitive on Windows). */
export function registryPathKey(projectPath: string, options: RegistryOptions = {}): string {
  return normalizePathKey(projectPath, options.platform ?? process.platform);
}

function slugifyId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'project';
}

function uniqueId(base: string, existing: readonly RegistryProject[]): string {
  const taken = new Set(existing.map((p) => p.id));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base}-${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}

async function pathExists(target: string): Promise<boolean> {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

/** Reads the raw machine registry; returns an empty registry when `projects.json` does not exist. */
export async function readRegistry(options: RegistryOptions = {}): Promise<RegistryFile> {
  const filePath = getRegistryPath(options);
  let text: string;
  try {
    text = await readFile(filePath, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return { version: 1, projects: [] };
    }
    throw error;
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new RegistryError(`Invalid registry JSON in ${filePath}: ${message}`);
  }
  const parsed = registryFileSchema.safeParse(raw);
  if (!parsed.success) {
    throw new RegistryError(`Invalid registry format in ${filePath}: ${parsed.error.message}`);
  }
  return parsed.data;
}

/**
 * Lists all registered projects together with their current availability on disk.
 * Moved or deleted project folders never cause an error: they are returned as `missing`
 * (or `uninitialized` when the directory exists without a `.coop` folder).
 */
export async function listRegisteredProjects(
  options: RegistryOptions = {},
): Promise<RegisteredProjectStatus[]> {
  const registry = await readRegistry(options);
  return Promise.all(
    registry.projects.map(async (project): Promise<RegisteredProjectStatus> => {
      if (!(await pathExists(project.path))) {
        return { ...project, availability: 'missing' };
      }
      const hasCoop = await pathExists(join(project.path, '.coop'));
      return { ...project, availability: hasCoop ? 'ok' : 'uninitialized' };
    }),
  );
}

/** Registers a project (or updates it if already registered under the same path). */
export async function registerProject(
  input: RegisterProjectInput,
  options: RegistryOptions = {},
): Promise<RegistryProject> {
  const filePath = getRegistryPath(options);
  const platform = options.platform ?? process.platform;
  const resolvedPath = resolve(input.path);
  const key = normalizePathKey(resolvedPath, platform);
  const nowIso = (input.now ?? new Date()).toISOString();

  await mkdir(dirname(filePath), { recursive: true });
  return withFileLock(
    filePath,
    async () => {
      const registry = await readRegistry(options);
      const existingIndex = registry.projects.findIndex(
        (p) => normalizePathKey(p.path, platform) === key,
      );
      if (existingIndex >= 0) {
        const existing = registry.projects[existingIndex] as RegistryProject;
        const updated: RegistryProject = {
          ...existing,
          name: input.name ?? existing.name,
          path: resolvedPath,
          lastOpenedAt: nowIso,
        };
        registry.projects[existingIndex] = updated;
        await writeFileAtomic(filePath, `${JSON.stringify(registry, null, 2)}\n`);
        return updated;
      }

      const name = input.name?.trim() || basename(resolvedPath) || 'project';
      const explicitId = input.id?.trim();
      if (explicitId && registry.projects.some((p) => p.id === explicitId)) {
        throw new RegistryError(`Project id "${explicitId}" is already registered.`);
      }
      const id = explicitId || uniqueId(slugifyId(name), registry.projects);
      const entry: RegistryProject = {
        id,
        name,
        path: resolvedPath,
        addedAt: nowIso,
      };
      registry.projects.push(entry);
      await writeFileAtomic(filePath, `${JSON.stringify(registry, null, 2)}\n`);
      return entry;
    },
    options.lockOptions,
  );
}

/** Changes machine settings of a registered project (null clears one); refuses an unknown path. */
export async function updateRegisteredProject(
  projectPath: string,
  change: { worktreesDir: string | null },
  options: RegistryOptions = {},
): Promise<RegistryProject> {
  const filePath = getRegistryPath(options);
  const key = registryPathKey(projectPath, options);
  await mkdir(dirname(filePath), { recursive: true });
  return withFileLock(
    filePath,
    async () => {
      const registry = await readRegistry(options);
      const entry = registry.projects.find((p) => registryPathKey(p.path, options) === key);
      if (!entry) {
        throw new RegistryError(
          `${resolve(projectPath)} is not connected on this computer: run "coop connect" in it first.`,
        );
      }
      if (change.worktreesDir === null) delete entry.worktreesDir;
      else entry.worktreesDir = change.worktreesDir;
      await writeFileAtomic(filePath, `${JSON.stringify(registry, null, 2)}\n`);
      return entry;
    },
    options.lockOptions,
  );
}

/** Changes settings of this machine that hold for every project (null clears one). */
export async function updateMachineSettings(
  change: { worktreesDir: string | null },
  options: RegistryOptions = {},
): Promise<void> {
  const filePath = getRegistryPath(options);
  await mkdir(dirname(filePath), { recursive: true });
  await withFileLock(
    filePath,
    async () => {
      const registry = await readRegistry(options);
      if (change.worktreesDir === null) delete registry.worktreesDir;
      else registry.worktreesDir = change.worktreesDir;
      await writeFileAtomic(filePath, `${JSON.stringify(registry, null, 2)}\n`);
    },
    options.lockOptions,
  );
}

export type UnregisterTarget = { id: string } | { path: string };

/** Removes a project from the registry by explicit `id` or `path`. Returns true if removed. */
export async function unregisterProject(
  target: UnregisterTarget,
  options: RegistryOptions = {},
): Promise<boolean> {
  const filePath = getRegistryPath(options);
  const platform = options.platform ?? process.platform;
  const targetKey = 'path' in target ? normalizePathKey(target.path, platform) : null;

  await mkdir(dirname(filePath), { recursive: true });
  return withFileLock(
    filePath,
    async () => {
      const registry = await readRegistry(options);
      const before = registry.projects.length;
      registry.projects = registry.projects.filter((p) =>
        'id' in target ? p.id !== target.id : normalizePathKey(p.path, platform) !== targetKey,
      );
      if (registry.projects.length === before) return false;
      await writeFileAtomic(filePath, `${JSON.stringify(registry, null, 2)}\n`);
      return true;
    },
    options.lockOptions,
  );
}

/** Removes all registry entries whose directory no longer exists on disk. */
export async function pruneMissingProjects(
  options: RegistryOptions = {},
): Promise<RegistryProject[]> {
  const filePath = getRegistryPath(options);
  await mkdir(dirname(filePath), { recursive: true });
  return withFileLock(
    filePath,
    async () => {
      const registry = await readRegistry(options);
      const kept: RegistryProject[] = [];
      const removed: RegistryProject[] = [];
      for (const project of registry.projects) {
        if (await pathExists(project.path)) kept.push(project);
        else removed.push(project);
      }
      if (removed.length > 0) {
        registry.projects = kept;
        await writeFileAtomic(filePath, `${JSON.stringify(registry, null, 2)}\n`);
      }
      return removed;
    },
    options.lockOptions,
  );
}
