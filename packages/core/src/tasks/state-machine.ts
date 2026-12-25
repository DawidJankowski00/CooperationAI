import { workModePolicy, type WorkMode } from '../config/work-mode.js';
import type { WritableValue } from './front-matter.js';
import { isMerged, type Task, type TaskStatus } from './schema.js';

/** Who asks for a change: the owner (the person, through the page or the CLI) or an agent. */
export type Actor = { kind: 'owner' } | { kind: 'agent'; id: string; family: string };

export type ReviewVerdict = 'done' | 'repair' | 'blocked';

export type TaskAction =
  | { type: 'accept' }
  | { type: 'take' }
  | { type: 'submit' }
  | { type: 'take_review' }
  | { type: 'review'; verdict: ReviewVerdict; reason?: string }
  | { type: 'repair_done' }
  | { type: 'release' }
  | { type: 'block'; reason: string }
  | { type: 'unblock'; to: Exclude<TaskStatus, 'proposed' | 'blocked'> }
  | { type: 'merge'; sha: string }
  | { type: 'set_status'; to: SettableStatus; reason?: string };

/** Statuses the owner can set directly (CA-44); `blocked` needs "block", `proposed` "accept". */
export const SETTABLE_STATUSES = ['todo', 'in_progress', 'review', 'repair', 'done'] as const;
export type SettableStatus = (typeof SETTABLE_STATUSES)[number];

export type ActionType = TaskAction['type'];

/** Front matter fields to write, as `FrontMatter.set` takes them. */
export type TaskChanges = Partial<Record<keyof Task & string, WritableValue>>;

export type TransitionResult = { ok: true; changes: TaskChanges } | { ok: false; reason: string };

/** Who may do an action, and from which statuses (§4.2 of the main plan). */
export const TRANSITIONS: Readonly<
  Record<ActionType, { from: readonly TaskStatus[]; by: 'owner' | 'agent' }>
> = {
  accept: { from: ['proposed'], by: 'owner' },
  take: { from: ['todo'], by: 'agent' },
  submit: { from: ['in_progress'], by: 'agent' },
  take_review: { from: ['review'], by: 'agent' },
  review: { from: ['review'], by: 'agent' },
  repair_done: { from: ['repair'], by: 'agent' },
  release: { from: ['in_progress', 'review'], by: 'owner' },
  block: { from: ['proposed', 'todo', 'in_progress', 'review', 'repair', 'done'], by: 'owner' },
  unblock: { from: ['blocked'], by: 'owner' },
  merge: { from: ['done'], by: 'owner' },
  set_status: {
    from: ['proposed', 'todo', 'in_progress', 'review', 'repair', 'done', 'blocked'],
    by: 'owner',
  },
};

/**
 * What can be done to an epic: it is never taken, written, reviewed or merged itself — it only
 * groups subtasks and is done when all of them are merged (main plan §4.1, §4.5).
 */
export const EPIC_ACTIONS: readonly ActionType[] = ['accept', 'block', 'unblock'];

const refuse = (reason: string): TransitionResult => ({ ok: false, reason });

/**
 * Checks an action against the task's status and the actor's role, and returns the fields to
 * change. Readiness (dependencies, owner questions) and the model-family review rule are checked
 * by the graph and agent modules on top of this. In a work mode without review (CA-46) handing a
 * task in ends in `done`, and the task keeps the mode, so it shows that nobody reviewed it.
 */
export function transition(
  task: Task,
  action: TaskAction,
  actor: Actor,
  mode: WorkMode = 'safe',
): TransitionResult {
  if (isMerged(task)) return refuse(`${task.id} is already merged.`);
  if (task.kind === 'epic' && !EPIC_ACTIONS.includes(action.type)) {
    return refuse(`${task.id} is an epic: work on its subtasks instead.`);
  }
  const rule = TRANSITIONS[action.type];
  if (!rule.from.includes(task.status)) {
    return refuse(`"${action.type}" is not possible while ${task.id} is ${task.status}.`);
  }
  if (rule.by === 'owner' && actor.kind !== 'owner') {
    return refuse(`Only the owner can ${action.type.replace('_', ' ')} a task.`);
  }
  if (rule.by === 'agent' && actor.kind !== 'agent') {
    return refuse(`"${action.type}" is done by an agent, not by the owner.`);
  }

  switch (action.type) {
    case 'accept':
      return { ok: true, changes: { status: 'todo' } };

    case 'take': {
      const agent = actor as Extract<Actor, { kind: 'agent' }>;
      if (task.assignee !== null && task.assignee !== agent.id) {
        return refuse(`${task.id} is reserved for ${task.assignee}.`);
      }
      return {
        ok: true,
        changes: { status: 'in_progress', author: agent.id, author_family: agent.family },
      };
    }

    case 'submit':
    case 'repair_done': {
      const agent = actor as Extract<Actor, { kind: 'agent' }>;
      if (agent.id !== task.author)
        return refuse(`Only the author (${task.author ?? 'none'}) can do that.`);
      const changes: TaskChanges = { status: workModePolicy(mode).review ? 'review' : 'done' };
      if (action.type === 'repair_done') changes.round = task.round + 1;
      if (mode !== 'safe') changes.work_mode = mode;
      else if (task.work_mode !== null) changes.work_mode = null;
      return { ok: true, changes };
    }

    case 'take_review': {
      const agent = actor as Extract<Actor, { kind: 'agent' }>;
      if (task.reviewer !== null)
        return refuse(`${task.id} is already reviewed by ${task.reviewer}.`);
      if (agent.id === task.author) return refuse('The author cannot review their own task.');
      return { ok: true, changes: { reviewer: agent.id, reviewer_family: agent.family } };
    }

    case 'review': {
      const agent = actor as Extract<Actor, { kind: 'agent' }>;
      if (task.reviewer === null) return refuse(`Take the review of ${task.id} first.`);
      if (agent.id !== task.reviewer)
        return refuse(`Only the reviewer (${task.reviewer}) can do that.`);
      if (action.verdict === 'repair' && task.round >= 1) {
        return refuse('There is only one repair round: in round 2 the verdict is done or blocked.');
      }
      if (action.verdict === 'blocked') {
        if (task.round < 1) return refuse('Round 1 ends in done or repair, not blocked.');
        if (!action.reason?.trim())
          return refuse('A blocked verdict needs the open finding as reason.');
        return { ok: true, changes: { status: 'blocked', blocked_reason: action.reason.trim() } };
      }
      return { ok: true, changes: { status: action.verdict } };
    }

    case 'release':
      return task.status === 'in_progress'
        ? { ok: true, changes: { status: 'todo', author: null, author_family: null } }
        : { ok: true, changes: { reviewer: null, reviewer_family: null } };

    case 'block':
      if (!action.reason.trim()) return refuse('Say why the task is blocked.');
      return { ok: true, changes: { status: 'blocked', blocked_reason: action.reason.trim() } };

    case 'unblock':
      return { ok: true, changes: { status: action.to, blocked_reason: null } };

    case 'merge':
      if (!action.sha.trim()) return refuse('The merge needs the commit sha.');
      return { ok: true, changes: { merged: action.sha.trim() } };

    case 'set_status': {
      // The owner's direct change (CA-44). It keeps the file consistent with the other actions.
      const to = action.to;
      if (!(SETTABLE_STATUSES as readonly string[]).includes(to)) {
        return refuse(`"${String(to)}" cannot be set directly; use block or accept.`);
      }
      if (to === task.status) return refuse(`${task.id} is already ${to}.`);
      if ((to === 'in_progress' || to === 'review' || to === 'repair') && task.author === null) {
        return refuse(`${task.id} has no author yet: assign it or let an agent take it first.`);
      }
      const changes: TaskChanges = { status: to };
      if (task.status === 'blocked') changes.blocked_reason = null;
      if (to === 'todo') {
        // Back to the queue: nobody holds it any more (as "release").
        Object.assign(changes, {
          author: null,
          author_family: null,
          reviewer: null,
          reviewer_family: null,
        });
        if (task.work_mode !== null) changes.work_mode = null;
      }
      return { ok: true, changes };
    }
  }
}

/** Writes the changes of a transition into a front matter document. */
export function applyChanges(
  document: { set(key: string, value: WritableValue): void },
  changes: TaskChanges,
): void {
  for (const [key, value] of Object.entries(changes)) {
    if (value !== undefined) document.set(key, value);
  }
}
