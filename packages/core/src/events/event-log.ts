import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import { withFileLock, type LockOptions } from '../tasks/files.js';

export const EVENT_TYPES = [
  'status_change',
  'claim',
  'release',
  'review',
  'merge',
  'task_created',
  'note',
  'question_asked',
  'skill_requested',
] as const;

export type KnownEventType = (typeof EVENT_TYPES)[number];

/**
 * One line of `.coop/events.jsonl` (§4.3 rule 7). Unknown keys pass through so newer event
 * metadata stays readable by older tools.
 */
export const coopEventSchema = z.looseObject({
  at: z.string().min(1),
  type: z.string().min(1),
  actor: z.string().min(1),
  actor_family: z.string().min(1).optional(),
  task_id: z.string().min(1).optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  note: z.string().optional(),
});

export type CoopEvent = z.infer<typeof coopEventSchema>;

export type CoopEventInput = Omit<CoopEvent, 'at'> & { at?: string };

export interface EventLogProblem {
  /** 1-based line number in `events.jsonl`. */
  line: number;
  reason: string;
}

export interface EventFilter {
  taskId?: string;
  actor?: string;
  type?: string;
  /** Inclusive ISO timestamp lower bound (lexicographical UTC comparison). */
  since?: string;
  /** Return at most the last `limit` matching events. */
  limit?: number;
}

export interface ReadEventsResult {
  events: CoopEvent[];
  problems: EventLogProblem[];
}

/** Path to `.coop/events.jsonl` inside `projectRoot`. */
export function eventsLogPath(projectRoot: string): string {
  return join(projectRoot, '.coop', 'events.jsonl');
}

/**
 * Validates and appends one event line to `logPath` (append-only, under a per-file lock).
 * Fills `at` with the current UTC ISO timestamp when omitted.
 */
export async function appendEvent(
  logPath: string,
  event: CoopEventInput,
  lockOptions?: LockOptions,
): Promise<CoopEvent> {
  const parsed = coopEventSchema.parse({
    ...event,
    at: event.at ?? new Date().toISOString(),
  });
  await mkdir(dirname(logPath), { recursive: true });
  await withFileLock(
    logPath,
    async () => {
      await appendFile(logPath, `${JSON.stringify(parsed)}\n`, 'utf8');
    },
    lockOptions,
  );
  return parsed;
}

/**
 * Reads `.coop/events.jsonl`. Returns empty lists when the file does not exist yet.
 * Malformed or invalid lines are reported in `problems` with their 1-based line number without
 * discarding valid events.
 */
export async function readEvents(
  logPath: string,
  filter: EventFilter = {},
): Promise<ReadEventsResult> {
  let text: string;
  try {
    text = await readFile(logPath, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return { events: [], problems: [] };
    }
    throw error;
  }

  const lines = text.split(/\r\n|\n|\r/);
  const events: CoopEvent[] = [];
  const problems: EventLogProblem[] = [];

  for (let i = 0; i < lines.length; i++) {
    const rawLine = (lines[i] as string).trim();
    if (rawLine === '') continue;
    let raw: unknown;
    try {
      raw = JSON.parse(rawLine);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      problems.push({ line: i + 1, reason: `Invalid JSON: ${message}` });
      continue;
    }
    const result = coopEventSchema.safeParse(raw);
    if (!result.success) {
      const details = result.error.issues
        .map((issue) => `${issue.path.join('.') || '<root>'}: ${issue.message}`)
        .join('; ');
      problems.push({ line: i + 1, reason: details });
      continue;
    }
    const ev = result.data;
    if (filter.taskId !== undefined && ev.task_id !== filter.taskId) continue;
    if (filter.actor !== undefined && ev.actor !== filter.actor) continue;
    if (filter.type !== undefined && ev.type !== filter.type) continue;
    if (filter.since !== undefined && ev.at < filter.since) continue;
    events.push(ev);
  }

  const limited =
    filter.limit !== undefined && filter.limit >= 0
      ? events.slice(Math.max(0, events.length - filter.limit))
      : events;

  return { events: limited, problems };
}
