import { mkdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import { withFileLock, writeFileAtomic, type LockOptions } from '../tasks/files.js';
import { WORK_MODES } from './work-mode.js';

export const DEFAULT_TRUSTED_SKILL_SOURCES = [
  'anthropics/skills',
  'openai/skills',
  'vercel-labs/agent-skills',
] as const;

/**
 * Review policy fixed by main plan §4.3 rules 4–5 (different model family, one repair round).
 * It holds wherever a task is reviewed at all; whether it is, is the owner's `workMode` (CA-46).
 * Using literals rejects weakening these rules in `.coop/config.json` instead of silently ignoring them.
 */
export const reviewPolicySchema = z.object({
  requireDifferentFamily: z.literal(true).default(true),
  maxRepairRounds: z.literal(1).default(1),
});

export const agentTasksConfigSchema = z.object({
  requireApproval: z.boolean().default(false),
  requireApprovalForFirstPlan: z.boolean().default(true),
});

export const issuesConfigSchema = z.object({
  label: z.string().min(1).default('coop'),
  autoImportMinutes: z.number().int().nonnegative().default(0),
  closeOnMerge: z.boolean().default(true),
});

/** Phase 2 CLI run settings (main plan §13, Q6: no auto-approve flags by default). */
export const runsConfigSchema = z.object({
  maxParallel: z.number().int().min(1).max(16).default(2),
  permissionFlags: z.record(z.string(), z.array(z.string().min(1))).default({}),
  /**
   * Auto-dispatch (main plan §13, CA-31), off by default: ready tasks, reviews and repairs start
   * by themselves on the listed agents (adapter ids) while `enabled` is true.
   */
  auto: z
    .object({
      enabled: z.boolean().default(false),
      agents: z.array(z.string().min(1)).default([]),
    })
    .default({ enabled: false, agents: [] }),
});

/** 24-hour local clock time `HH:MM` (00:00–23:59). */
export const clockTimeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'must be a 24-hour clock time HH:MM (00:00–23:59)');

/** Quiet-hours window for owner notifications (main plan §13, CA-35). */
export const quietHoursSchema = z.object({
  start: clockTimeSchema,
  end: clockTimeSchema,
});

/** Owner notification settings (main plan §13, CA-35). */
export const notificationsConfigSchema = z.object({
  toast: z.boolean().default(false),
  quietHours: quietHoursSchema.nullable().default(null),
});

export const projectConfigSchema = z.looseObject({
  prefix: z
    .string()
    .regex(/^[A-Z][A-Z0-9]*$/, 'must be uppercase letters/digits such as CA')
    .default('CA'),
  tasksDir: z.string().min(1).default('.coop/tasks'),
  planFile: z.string().min(1).default('.coop/plan.md'),
  areas: z.array(z.string().min(1)).default([]),
  checks: z.array(z.string().min(1)).default(['pnpm check']),
  /** How strict the work is (CA-46): see `work-mode.ts`. */
  workMode: z.enum(WORK_MODES).default('safe'),
  reviewPolicy: reviewPolicySchema.default({
    requireDifferentFamily: true,
    maxRepairRounds: 1,
  }),
  agentTasks: agentTasksConfigSchema.default({
    requireApproval: false,
    requireApprovalForFirstPlan: true,
  }),
  issues: issuesConfigSchema.default({
    label: 'coop',
    autoImportMinutes: 0,
    closeOnMerge: true,
  }),
  runs: runsConfigSchema.default({
    maxParallel: 2,
    permissionFlags: {},
    auto: { enabled: false, agents: [] },
  }),
  notifications: notificationsConfigSchema.default({
    toast: false,
    quietHours: null,
  }),
  trustedSkillSources: z.array(z.string().min(1)).default([...DEFAULT_TRUSTED_SKILL_SOURCES]),
  port: z.number().int().min(1024).max(65535).default(4747),
  language: z.enum(['en', 'pl']).default('en'),
  theme: z.enum(['system', 'light', 'dark']).default('system'),
});

export type ProjectConfig = z.infer<typeof projectConfigSchema>;
export type ProjectConfigInput = z.input<typeof projectConfigSchema>;

export type ParsedProjectConfig =
  | { ok: true; path: string; exists: boolean; config: ProjectConfig }
  | { ok: false; path: string; reason: string };

/** Returns the default project configuration. */
export function defaultProjectConfig(): ProjectConfig {
  return projectConfigSchema.parse({});
}

/** Path to `.coop/config.json` inside `projectRoot`. */
export function projectConfigPath(projectRoot: string): string {
  return join(projectRoot, '.coop', 'config.json');
}

/** Parses and validates raw JSON text for `.coop/config.json`. */
export function parseProjectConfig(text: string, path = '<config.json>'): ParsedProjectConfig {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, path, reason: `Invalid JSON: ${message}` };
  }
  const result = projectConfigSchema.safeParse(raw);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.') || '<root>'}: ${issue.message}`)
      .join('; ');
    return { ok: false, path, reason: details };
  }
  return { ok: true, path, exists: true, config: result.data };
}

/**
 * Reads `.coop/config.json` for a project. Returns defaults with `exists: false` when the file
 * does not exist yet; never throws on invalid JSON or schema errors.
 */
export async function readProjectConfig(projectRoot: string): Promise<ParsedProjectConfig> {
  const path = projectConfigPath(projectRoot);
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return { ok: true, path, exists: false, config: defaultProjectConfig() };
    }
    throw error;
  }
  return parseProjectConfig(text, path);
}

/** Validates and writes `.coop/config.json` atomically under a per-file lock. */
export async function writeProjectConfig(
  projectRoot: string,
  input: ProjectConfigInput,
  lockOptions?: LockOptions,
): Promise<ProjectConfig> {
  const config = projectConfigSchema.parse(input);
  const path = projectConfigPath(projectRoot);
  await mkdir(dirname(path), { recursive: true });
  await withFileLock(
    path,
    async () => {
      await writeFileAtomic(path, `${JSON.stringify(config, null, 2)}\n`);
    },
    lockOptions,
  );
  return config;
}
