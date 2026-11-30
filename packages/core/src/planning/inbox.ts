import { existsSync, readFileSync } from 'node:fs';
import { mkdir, rename } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { appendEvent, eventsLogPath } from '../events/event-log.js';
import { withFileLock, writeFileAtomic } from '../tasks/files.js';
import type { Task } from '../tasks/schema.js';
import { CoopError, loadProjectState, type Project } from '../project/project.js';
import { applyAction } from '../project/workflow.js';

/** Agent-created tasks the owner has already looked at (main plan §4.5, "new from agent"). */
export const SEEN_FILE = '.coop/seen.json';
/** Where rejected proposals go: kept for reference, never read as tasks. */
export const REJECTED_DIR = '.coop/rejected';

const fromAgent = (task: Task) => task.origin.startsWith('agent:');

/** The ids of agent-created tasks the owner has seen. A broken file counts as empty. */
export function readSeen(root: string): Set<string> {
  const file = join(root, SEEN_FILE);
  if (!existsSync(file)) return new Set();
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as { tasks?: unknown };
    return new Set(
      Array.isArray(parsed.tasks)
        ? parsed.tasks.filter((t): t is string => typeof t === 'string')
        : [],
    );
  } catch {
    return new Set();
  }
}

/** Records that the owner has seen these tasks (they leave "new from agent"). */
export async function markSeen(root: string, ids: readonly string[]): Promise<string[]> {
  const file = join(root, SEEN_FILE);
  await mkdir(dirname(file), { recursive: true });
  return withFileLock(file, async () => {
    const seen = readSeen(root);
    const added = ids.map((id) => id.trim().toUpperCase()).filter((id) => id && !seen.has(id));
    if (added.length === 0) return [];
    for (const id of added) seen.add(id);
    await writeFileAtomic(file, `${JSON.stringify({ tasks: [...seen].sort() }, null, 2)}\n`);
    return added;
  });
}

export interface AgentInbox {
  /** Waiting for the owner's approval (`proposed`). */
  proposed: Task[];
  /** Created by agents without approval and not seen by the owner yet (not merged). */
  newFromAgent: Task[];
}

/** What agents created that waits for the owner: proposals, and new tasks not seen yet. */
export function agentInbox(tasks: readonly Task[], seen: ReadonlySet<string>): AgentInbox {
  return {
    proposed: tasks.filter((t) => t.status === 'proposed'),
    newFromAgent: tasks.filter(
      (t) => fromAgent(t) && t.status !== 'proposed' && !t.merged && !seen.has(t.id),
    ),
  };
}

/**
 * Accepts proposals (`proposed` → `todo`) as the owner, one action each; the ids are also marked
 * as seen. Stops at the first refusal, keeping the ones already accepted.
 */
export async function acceptProposals(
  project: Project,
  ids: readonly string[],
  now: Date,
): Promise<string[]> {
  const accepted: string[] = [];
  for (const id of ids) {
    const result = await applyAction(project, id, { type: 'accept' }, { kind: 'owner' }, now);
    accepted.push(result.id);
  }
  await markSeen(project.root, accepted);
  return accepted;
}

/**
 * Rejects proposals: their files move to `.coop/rejected/` (kept, never read as tasks) and the
 * event log says so. Only `proposed` tasks can be rejected, and only together with every task that
 * depends on them or belongs to them (an epic's subtasks), so no remaining task points to nothing.
 */
export async function rejectProposals(
  project: Project,
  ids: readonly string[],
  now: Date,
): Promise<string[]> {
  const state = loadProjectState(project);
  const wanted = new Set(ids.map((id) => id.trim().toUpperCase()));
  if (wanted.size === 0) throw new CoopError('usage', 'Nothing to reject.');
  const byId = new Map(state.tasks.map((t) => [t.task.id, t]));
  for (const id of wanted) {
    const loaded = byId.get(id);
    if (!loaded) throw new CoopError('not_found', `There is no task ${id}.`);
    if (loaded.task.status !== 'proposed')
      throw new CoopError(
        'refused',
        `${id} is ${loaded.task.status}, not a proposal: only proposed tasks can be rejected (block it instead).`,
      );
  }
  for (const { task } of state.tasks) {
    if (wanted.has(task.id)) continue;
    const needs = [...task.depends_on, ...(task.parent ? [task.parent] : [])].filter((d) =>
      wanted.has(d),
    );
    if (needs.length > 0)
      throw new CoopError(
        'refused',
        `${task.id} depends on ${needs.join(', ')}: reject it too, or change its dependencies first.`,
      );
  }
  const dir = join(project.root, REJECTED_DIR);
  await mkdir(dir, { recursive: true });
  const rejected: string[] = [];
  for (const id of wanted) {
    const loaded = byId.get(id);
    if (!loaded) continue;
    await rename(loaded.file, join(dir, basename(loaded.file)));
    await appendEvent(eventsLogPath(project.root), {
      at: now.toISOString(),
      type: 'note',
      actor: 'owner',
      task_id: id,
      from: 'proposed',
      note: 'proposal rejected',
    });
    rejected.push(id);
  }
  return rejected;
}
