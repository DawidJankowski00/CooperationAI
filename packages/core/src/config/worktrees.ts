import { randomBytes } from 'node:crypto';
import { existsSync, realpathSync, statSync } from 'node:fs';
import { mkdir, rm, rmdir, statfs, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import {
  RegistryError,
  readRegistry,
  registryPathKey,
  updateMachineSettings,
  updateRegisteredProject,
  type RegistryOptions,
} from './registry.js';

/**
 * Where the worktrees of a project go (CA-45): `<chosen folder>/<repo>-wt`, or next to the
 * repository when the owner chose none. The repository name stays in the path, so two projects can
 * share one folder although both have a CA-01.
 */
export function worktreesFolder(projectRoot: string, dir?: string | null): string {
  const root = resolve(projectRoot);
  return join(dir ? resolve(dir) : dirname(root), `${basename(root)}-wt`);
}

export interface WorktreesSetting {
  /** The project's own folder on this machine, or null. */
  own: string | null;
  /** The default folder of this machine (CA-47), or null; null too when it lies in the project. */
  machine: string | null;
}

/** Both folders that decide where the worktrees of a project go. */
export async function readWorktreesSetting(
  projectRoot: string,
  options: RegistryOptions = {},
): Promise<WorktreesSetting> {
  const key = registryPathKey(projectRoot, options);
  const registry = await readRegistry(options);
  const entry = registry.projects.find((p) => registryPathKey(p.path, options) === key);
  const machine = registry.worktreesDir ?? null;
  return {
    own: entry?.worktreesDir ?? null,
    // A project connected after the default was chosen may contain it.
    machine: machine && isInside(realPath(machine), realPath(projectRoot)) ? null : machine,
  };
}

/**
 * The folder for the worktrees of this project on this machine: its own, else the machine's
 * default, else null (next to the repository).
 */
export async function readWorktreesDir(
  projectRoot: string,
  options: RegistryOptions = {},
): Promise<string | null> {
  const { own, machine } = await readWorktreesSetting(projectRoot, options);
  return own ?? machine;
}

/** The default folder for new worktrees on this machine, or null (next to each repository). */
export async function readDefaultWorktreesDir(
  options: RegistryOptions = {},
): Promise<string | null> {
  return (await readRegistry(options)).worktreesDir ?? null;
}

/** The nearest existing folder of `path`, itself included; null when not even the drive exists. */
function nearestExisting(path: string): string | null {
  let current = resolve(path);
  while (!existsSync(current)) {
    const parent = dirname(current);
    if (parent === current) return null;
    current = parent;
  }
  return current;
}

/** `path` with its existing part resolved through symbolic links and junctions. */
function realPath(path: string): string {
  const existing = nearestExisting(path);
  if (existing === null) return resolve(path);
  return join(realpathSync.native(existing), relative(existing, resolve(path)));
}

function isInside(child: string, parent: string): boolean {
  const rel = relative(parent, child);
  return rel === '' || (!isAbsolute(rel) && rel.split(/[\\/]/)[0] !== '..');
}

/**
 * Why `dir` cannot hold the worktrees of the project (null: of any project), or null when it can
 * (nothing is written).
 */
export function worktreesDirProblem(projectRoot: string | null, dir: string): string | null {
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f]/.test(dir)) return 'The folder name has control characters.';
  if (!isAbsolute(dir) || (process.platform === 'win32' && !/^([a-z]:[\\/]|\\\\)/i.test(dir))) {
    return `Give a full path (for example ${process.platform === 'win32' ? 'D:\\worktrees' : '/data/worktrees'}), not "${dir}".`;
  }
  if (projectRoot !== null && isInside(realPath(dir), realPath(projectRoot))) {
    return 'The folder is inside the project: its worktrees would show up as files of the project.';
  }
  const existing = nearestExisting(dir);
  if (existing === null) return `There is no such drive: ${dir}.`;
  if (!statSync(existing).isDirectory()) return `${existing} is a file, not a folder.`;
  return null;
}

/**
 * Creates the folder and tries it with a small file, so a read-only or full disk is refused here
 * and not in the middle of a task; then saves it. Nothing is left behind when saving fails.
 */
async function saveFolder(dir: string, save: (folder: string) => Promise<unknown>) {
  const folder = resolve(dir);
  const created = !existsSync(folder);
  const probe = join(folder, `.coop-write-test-${randomBytes(4).toString('hex')}`);
  try {
    await mkdir(folder, { recursive: true });
    await writeFile(probe, '');
    await rm(probe);
  } catch (error) {
    throw new RegistryError(
      `Cannot write to ${folder} (${(error as NodeJS.ErrnoException).code ?? String(error)}).`,
    );
  }
  try {
    await save(folder);
  } catch (error) {
    // Not saved: leave no empty folder behind (rmdir removes only an empty one).
    if (created) await rmdir(folder).catch(() => undefined);
    throw error;
  }
  return folder;
}

/**
 * Sets (or with null clears) the project's own folder for new worktrees. Existing worktrees stay
 * where they are.
 */
export async function setWorktreesDir(
  projectRoot: string,
  dir: string | null,
  options: RegistryOptions = {},
): Promise<string | null> {
  const wanted = dir?.trim() ? dir.trim() : null;
  if (wanted === null) {
    await updateRegisteredProject(projectRoot, { worktreesDir: null }, options);
    return null;
  }
  const problem = worktreesDirProblem(projectRoot, wanted);
  if (problem) throw new RegistryError(problem);
  return saveFolder(wanted, (folder) =>
    updateRegisteredProject(projectRoot, { worktreesDir: folder }, options),
  );
}

/**
 * Sets (or with null clears) the default folder for new worktrees of every project without its own
 * (CA-47). Refused when it lies inside a connected project.
 */
export async function setDefaultWorktreesDir(
  dir: string | null,
  options: RegistryOptions = {},
): Promise<string | null> {
  const wanted = dir?.trim() ? dir.trim() : null;
  if (wanted === null) {
    await updateMachineSettings({ worktreesDir: null }, options);
    return null;
  }
  const problem = worktreesDirProblem(null, wanted);
  if (problem) throw new RegistryError(problem);
  for (const project of (await readRegistry(options)).projects) {
    if (isInside(realPath(wanted), realPath(project.path))) {
      throw new RegistryError(
        `The folder is inside the project ${project.name} (${project.path}): worktrees would show up as its files.`,
      );
    }
  }
  return saveFolder(wanted, (folder) => updateMachineSettings({ worktreesDir: folder }, options));
}

/** Free bytes on the disk of `path` (of its nearest existing folder), or null when unknown. */
export async function freeBytes(path: string): Promise<number | null> {
  const existing = nearestExisting(path);
  if (existing === null) return null;
  try {
    const stats = await statfs(existing);
    return stats.bavail * stats.bsize;
  } catch {
    return null;
  }
}
