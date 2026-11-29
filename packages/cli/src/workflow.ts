import {
  appendEvent,
  applyChanges,
  authorize,
  declareAgent,
  eventsLogPath,
  taskOverlap,
  toolOf,
  updateTaskFile,
  type Actor,
  type AgentIdentity,
  type TaskAction,
  type TaskChanges,
} from '@cooperationai/core';
import { CliError, EXIT } from './io.js';
import { findTask, loadState, type Project } from './project.js';

/**
 * The agent a command runs as: `--as` / `--family`, else COOP_AGENT / COOP_FAMILY. The family is
 * filled from tools that always run one (Claude Code → claude) and required for the others.
 */
export function resolveAgent(
  as: string | undefined,
  family: string | undefined,
  env: NodeJS.ProcessEnv,
): AgentIdentity {
  const id = as ?? env['COOP_AGENT'];
  if (!id)
    throw new CliError(
      EXIT.usage,
      'Say which agent you are: --as <agent> (e.g. --as claude-code) or COOP_AGENT.',
    );
  const result = declareAgent({
    id,
    tool: toolOf(id),
    session: 'cli',
    ...((family ?? env['COOP_FAMILY']) ? { family: family ?? env['COOP_FAMILY'] } : {}),
  });
  if (!result.ok) throw new CliError(EXIT.usage, result.reason);
  return result.agent;
}

export interface ActionResult {
  id: string;
  action: TaskAction['type'];
  from: string;
  to: string;
  changes: TaskChanges;
}

/**
 * Checks an action against every rule — status and role (CA-01), one task per agent and the
 * model-family review rule (CA-03), readiness and file overlaps (CA-02) — and writes it under the
 * file's lock, then logs the event. A refusal changes nothing.
 */
export async function act(
  project: Project,
  taskId: string,
  action: TaskAction,
  actor: Actor,
  now: Date,
): Promise<ActionResult> {
  const state = loadState(project);
  const loaded = findTask(state, taskId);
  const all = state.tasks.map((t) => t.task);

  if (action.type === 'take') {
    if (!state.graph.isReady(loaded.task.id) && loaded.task.status === 'todo') {
      const waits = state.graph.waits(loaded.task.id);
      throw new CliError(
        EXIT.refused,
        `${loaded.task.id} is not ready: it waits for ${[...waits.tasks, ...waits.questions].join(', ') || 'a problem in the plan (coop board)'}.`,
      );
    }
    const busy = all.filter(
      (t) => (t.status === 'in_progress' || t.status === 'repair') && t.id !== loaded.task.id,
    );
    for (const other of busy) {
      const overlap = taskOverlap(loaded.task, other);
      if (overlap.length > 0) {
        throw new CliError(
          EXIT.refused,
          `${loaded.task.id} changes the same files as ${other.id}, which is in progress (${overlap.map(([a, b]) => `${a} ~ ${b}`).join(', ')}): wait until it is merged.`,
        );
      }
    }
  }

  const check = authorize(loaded.task, action, actor, all);
  if (!check.ok) throw new CliError(EXIT.refused, check.reason);

  const { task } = await updateTaskFile(loaded.file, (document, current) => {
    // The file may have changed since it was read: check again under the lock.
    const again = authorize(current, action, actor, all);
    if (!again.ok) throw new CliError(EXIT.refused, again.reason);
    applyChanges(document, again.changes);
  });

  const actorId = actor.kind === 'owner' ? 'owner' : actor.id;
  await appendEvent(eventsLogPath(project.root), {
    at: now.toISOString(),
    type: action.type === 'merge' ? 'merge' : 'status_change',
    actor: actorId,
    ...(actor.kind === 'agent' ? { actor_family: actor.family } : {}),
    task_id: task.id,
    from: loaded.task.status,
    to: task.status,
    note: action.type,
  });
  return {
    id: task.id,
    action: action.type,
    from: loaded.task.status,
    to: task.status,
    changes: check.changes,
  };
}
