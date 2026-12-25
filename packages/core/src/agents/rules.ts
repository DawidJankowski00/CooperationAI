import type { WorkMode } from '../config/work-mode.js';
import type { Task } from '../tasks/schema.js';
import {
  transition,
  type Actor,
  type TaskAction,
  type TransitionResult,
} from '../tasks/state-machine.js';
import { claimsOf } from './claims.js';
import { defaultFamily, toolOf } from './identity.js';

/**
 * The model family of a task's author: `author_family`, or — for task files written before the
 * field existed — the fixed family of the author's tool. Null when it cannot be known.
 */
export function authorFamily(task: Pick<Task, 'author' | 'author_family'>): string | null {
  return task.author_family ?? defaultFamily(task.author === null ? null : toolOf(task.author));
}

const refuse = (reason: string): TransitionResult => ({ ok: false, reason });

/**
 * The agent rules of main plan §4.3 on top of the status rules of `transition`:
 * one task per agent at a time (rule 2), and no review by the author's own model family
 * (rule 4) — compared by family, not by tool, so Claude running in Antigravity cannot review
 * Claude Code's work. Readiness and file overlaps come from the task graph and are checked by
 * the caller that has it.
 */
export function authorize(
  task: Task,
  action: TaskAction,
  actor: Actor,
  allTasks: readonly Task[],
  mode: WorkMode = 'safe',
): TransitionResult {
  const base = transition(task, action, actor, mode);
  if (!base.ok || actor.kind !== 'agent') return base;

  if (action.type === 'take' || action.type === 'take_review') {
    const held = claimsOf(allTasks).find((c) => c.agentId === actor.id && c.taskId !== task.id);
    if (held) {
      return refuse(`${actor.id} is already ${held.activity} ${held.taskId}: one task at a time.`);
    }
  }

  if (action.type === 'take_review' || action.type === 'review') {
    const author = authorFamily(task);
    if (author === null) {
      return refuse(
        `The model family of ${task.id}'s author (${task.author ?? 'none'}) is unknown: the owner sets author_family first.`,
      );
    }
    const reviewer =
      action.type === 'review' ? (task.reviewer_family ?? actor.family) : actor.family;
    if (reviewer === author || actor.family === author) {
      return refuse(
        `${task.id} was written by a ${author} model: a model of another family reviews it.`,
      );
    }
  }
  return base;
}
