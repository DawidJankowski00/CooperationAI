import { authorize } from '../agents/rules.js';
import type { WorkMode } from '../config/work-mode.js';
import { appendEvent, eventsLogPath } from '../events/event-log.js';
import { taskOverlap } from '../graph/overlaps.js';
import { handInProblem } from '../merge/auto-merge.js';
import { updateTaskFile } from '../tasks/files.js';
import type { FrontMatter } from '../tasks/front-matter.js';
import {
  applyChanges,
  type Actor,
  type TaskAction,
  type TaskChanges,
} from '../tasks/state-machine.js';
import { CoopError, findLoadedTask, loadProjectState, type Project } from './project.js';

export interface ActionResult {
  id: string;
  action: TaskAction['type'];
  from: string;
  to: string;
  changes: TaskChanges;
}

export interface ActOptions {
  /** Also changes the task's body (the log, a review round) in the same locked write. */
  editBody?: (body: string, document: FrontMatter) => string;
}

/**
 * Checks an action against every rule — status and role (CA-01), one task per agent and the
 * model-family review rule (CA-03), readiness and file overlaps (CA-02) — and writes it under the
 * task file's lock, then logs the event. A refusal throws `CoopError('refused')` and changes
 * nothing.
 */
export async function applyAction(
  project: Project,
  taskId: string,
  action: TaskAction,
  actor: Actor,
  now: Date,
  options: ActOptions = {},
): Promise<ActionResult> {
  const state = loadProjectState(project);
  const loaded = findLoadedTask(state, taskId);
  const all = state.tasks.map((t) => t.task);

  if (action.type === 'take') {
    if (loaded.task.status === 'todo' && !state.graph.isReady(loaded.task.id)) {
      const waits = state.graph.waits(loaded.task.id);
      throw new CoopError(
        'refused',
        `${loaded.task.id} is not ready: it waits for ${[...waits.tasks, ...waits.questions].join(', ') || 'a problem in the plan (see the board)'}.`,
      );
    }
    for (const other of all) {
      if (
        other.id === loaded.task.id ||
        (other.status !== 'in_progress' && other.status !== 'repair')
      )
        continue;
      const overlap = taskOverlap(loaded.task, other);
      if (overlap.length > 0) {
        throw new CoopError(
          'refused',
          `${loaded.task.id} changes the same files as ${other.id}, which is in progress (${overlap.map(([a, b]) => `${a} ~ ${b}`).join(', ')}): wait until it is merged.`,
        );
      }
    }
  }

  const mode = project.config.workMode;
  if (authorize(loaded.task, action, actor, all, mode).ok) {
    const problem = await handInProblem(project, loaded.task, action);
    if (problem) throw new CoopError('refused', problem);
  }

  // The rules are checked on the file as it is under the lock, so a change another agent made a
  // moment ago is taken into account.
  const { task, result } = await updateTaskFile(loaded.file, (document, current) => {
    const check = authorize(current, action, actor, all, mode);
    if (!check.ok) throw new CoopError('refused', check.reason);
    applyChanges(document, check.changes);
    if (options.editBody) document.body = options.editBody(document.body, document);
    return { from: current.status, changes: check.changes };
  });

  await appendEvent(eventsLogPath(project.root), {
    at: now.toISOString(),
    type: action.type === 'merge' ? 'merge' : 'status_change',
    actor: actor.kind === 'owner' ? 'owner' : actor.id,
    ...(actor.kind === 'agent' ? { actor_family: actor.family } : {}),
    task_id: task.id,
    from: result.from,
    to: task.status,
    note: actionNote(action, task.status, mode),
  });
  return {
    id: task.id,
    action: action.type,
    from: result.from,
    to: task.status,
    changes: result.changes,
  };
}

/** The history note of an action; it says when a work mode left the review out (CA-46). */
export function actionNote(action: TaskAction, to: string, mode: WorkMode): string {
  const handedIn = action.type === 'submit' || action.type === 'repair_done';
  return handedIn && to === 'done' ? `${action.type}: no review (${mode})` : action.type;
}

const REVIEW_MARKER = '<!-- Review rounds are appended below';

/**
 * Adds text at the end of the author's Log section (before the review-rounds marker or the
 * first review round), keeping everything else of the body as it is.
 */
export function appendToLog(body: string, text: string): string {
  const eol = body.includes('\r\n') ? '\r\n' : '\n';
  const lines = body.split(/\r?\n/);
  const log = lines.findIndex((l) => /^##\s+Log\b/i.test(l));
  const block = text.trim().split(/\r?\n/);
  if (log < 0)
    return `${body.replace(/\s*$/, '')}${eol}${eol}## Log (author)${eol}${eol}${block.join(eol)}${eol}`;
  let end = lines.findIndex((l, i) => i > log && (l.startsWith(REVIEW_MARKER) || /^##\s/.test(l)));
  if (end < 0) end = lines.length;
  // Drop the template's placeholder comment once real text arrives.
  const section = lines
    .slice(log + 1, end)
    .filter((l) => !/^<!--.*-->$/.test(l.trim()) || l.startsWith(REVIEW_MARKER));
  while (section.length && section[section.length - 1]?.trim() === '') section.pop();
  while (section.length && section[0]?.trim() === '') section.shift();
  const merged = [...section, ...(section.length ? [''] : []), ...block];
  return [...lines.slice(0, log + 1), '', ...merged, '', ...lines.slice(end)].join(eol);
}

/** Adds a section (a review round, the answers to one) at the end of the body. */
export function appendSection(body: string, text: string): string {
  const eol = body.includes('\r\n') ? '\r\n' : '\n';
  return `${body.replace(/\s*$/, '')}${eol}${eol}${text.trim().split(/\r?\n/).join(eol)}${eol}`;
}
