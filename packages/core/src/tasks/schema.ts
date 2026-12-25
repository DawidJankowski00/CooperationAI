import { z } from 'zod';
import { WORK_MODES } from '../config/work-mode.js';

/** Statuses a task file can hold. "merged" is not a status: a task is merged when `merged` is set. */
export const TASK_STATUSES = [
  'proposed',
  'todo',
  'in_progress',
  'review',
  'repair',
  'done',
  'blocked',
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_KINDS = ['task', 'epic'] as const;
export type TaskKind = (typeof TASK_KINDS)[number];

/** `LE-07`, `CA-123`, epics `CA-E1`. */
export const taskIdSchema = z
  .string()
  .regex(/^[A-Z][A-Z0-9]*-E?\d{1,4}$/, 'must look like CA-07 (or CA-E1 for an epic)');

/** Agent ids are tool names such as `claude-code`, `antigravity`, `codex` (lowercase). */
export const agentIdSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9._-]*$/, 'must be a lowercase agent id such as claude-code');

/** Model families: `claude`, `gemini`, `gpt`, `other`, … (lowercase). */
export const familySchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]*$/, 'must be a lowercase model family such as claude');

export const originSchema = z
  .string()
  .regex(
    /^(owner|agent:[a-z0-9][a-z0-9._-]*|issue:\d+)$/,
    'must be owner, agent:<id> or issue:<n>',
  );

const optionalText = z.string().nullable().default(null);
const list = <T extends z.ZodType<string>>(item: T) => z.array(item).default([]);
/**
 * A whole number written as digits (or a number from code). No coercion of lists or empty text:
 * `round: []` or `issue: [42]` is reported, not read as 0 or 42. Empty stays null.
 */
const optionalCount = z
  .unknown()
  .default(null)
  .transform((value, ctx): number | null => {
    if (value === null || value === undefined) return null;
    const n =
      typeof value === 'number'
        ? value
        : typeof value === 'string' && /^\d+$/.test(value)
          ? Number(value)
          : NaN;
    if (Number.isSafeInteger(n) && n >= 0) return n;
    ctx.addIssue({ code: 'custom', message: 'must be a whole number such as 0 or 12' });
    return z.NEVER;
  });

/**
 * The front matter of a task file. Unknown keys are kept (and written back untouched);
 * only the known ones are checked.
 */
export const taskSchema = z.looseObject({
  id: taskIdSchema,
  title: z.string().min(1, 'must not be empty'),
  area: optionalText,
  kind: z
    .enum(TASK_KINDS)
    .nullable()
    .default(null)
    .transform((v) => v ?? 'task'),
  parent: taskIdSchema.nullable().default(null),
  origin: originSchema
    .nullable()
    .default(null)
    .transform((v) => v ?? 'owner'),
  status: z.enum(TASK_STATUSES),
  assignee: agentIdSchema.nullable().default(null),
  author: agentIdSchema.nullable().default(null),
  author_family: familySchema.nullable().default(null),
  reviewer: agentIdSchema.nullable().default(null),
  reviewer_family: familySchema.nullable().default(null),
  depends_on: list(taskIdSchema),
  blocked_by: list(z.string().min(1)),
  files: list(z.string().min(1)),
  estimate: z
    .string()
    .regex(/^\d+(\.\d+)?d$/, 'must be days such as 0.5d or 1d')
    .nullable()
    .default(null),
  branch: optionalText,
  worktree: optionalText,
  round: optionalCount.transform((v) => v ?? 0),
  merged: optionalText,
  issue: optionalCount,
  blocked_reason: optionalText,
  /** The mode the task was handed in under, when it was not `safe` (CA-46). */
  work_mode: z.enum(WORK_MODES).nullable().default(null),
});

export type Task = z.infer<typeof taskSchema>;

/** Keys the schema knows, in the order new task files write them. */
export const TASK_KEYS = Object.keys(taskSchema.shape) as (keyof Task & string)[];

export function isMerged(task: Pick<Task, 'merged'>): boolean {
  return task.merged !== null && task.merged.trim() !== '';
}
