/**
 * Auto-dispatch planning (main plan §13, CA-31): which runs to start now. Pure: it reads the task
 * graph, the running runs and the agents the owner allowed, and returns the starts.
 *
 * Rules, in this order:
 * 1. Never more than `maxParallel` running runs in the project, never two runs on one agent, never
 *    two runs on one task.
 * 2. Reviews first (they unblock merges): a task in `review` gets a free agent of **another family**
 *    than its author's. A task whose author family is unknown is not reviewed automatically. If
 *    someone outside the pool already took the review (`reviewer:`), it is left to them.
 * 3. Repairs: a task in `repair` goes back to its own author agent, when that agent is in the pool
 *    and free.
 * 4. Ready tasks, by step, then id: a ready task (dependencies merged, nobody took it) starts on a
 *    free agent unless its `files` overlap a task in work or a task started in this round.
 * 5. Each (task, role, round) starts at most once (`alreadyStarted`): a run that ended without
 *    moving its task is not restarted in a loop; the owner starts it again from Dispatch.
 *
 * Nothing here merges: merging stays the owner's decision (AGENTS.md rule 3).
 */

import {
  authorFamily,
  taskOverlap,
  type Role,
  type Task,
  type TaskGraph,
} from '@cooperationai/core';

export interface PoolAgent {
  /** Adapter id, e.g. `claude-code`. */
  agentId: string;
  family: string;
}

export interface RunningRun {
  taskId: string;
  agentId: string;
}

export interface PlannedStart {
  taskId: string;
  agentId: string;
  family: string;
  role: Role;
  /** The task's round when started: with `taskId` and `role` it is the start's key. */
  round: number;
}

export interface WaitingTask {
  taskId: string;
  reason: string;
}

export interface DispatchPlanInput {
  graph: TaskGraph;
  pool: readonly PoolAgent[];
  running: readonly RunningRun[];
  maxParallel: number;
  /** Keys (`startKey`) of starts made before. */
  alreadyStarted: ReadonlySet<string>;
}

export interface DispatchPlan {
  starts: PlannedStart[];
  waiting: WaitingTask[];
}

/** The key of one automatic start: a task, a role and the task's round. */
export function startKey(taskId: string, role: Role, round: number): string {
  return `${taskId}:${role}:${round}`;
}

const IN_WORK = new Set(['in_progress', 'review', 'repair']);

function byStepThenId(graph: TaskGraph) {
  return (a: Task, b: Task) =>
    (graph.step(a.id) ?? Number.MAX_SAFE_INTEGER) - (graph.step(b.id) ?? Number.MAX_SAFE_INTEGER) ||
    a.id.localeCompare(b.id, 'en', { numeric: true });
}

export function planAutoDispatch(input: DispatchPlanInput): DispatchPlan {
  const { graph, pool } = input;
  const starts: PlannedStart[] = [];
  const waiting: WaitingTask[] = [];
  const busyAgents = new Set(input.running.map((r) => r.agentId));
  const busyTasks = new Set(input.running.map((r) => r.taskId));
  let slots = Math.max(0, input.maxParallel - input.running.length);
  const tasks = graph.uniqueTasks().filter((t) => t.kind !== 'epic');
  const inPool = (agentId: string | null) => pool.find((a) => a.agentId === agentId);

  const take = (task: Task, agent: PoolAgent, role: Role) => {
    starts.push({
      taskId: task.id,
      agentId: agent.agentId,
      family: agent.family,
      role,
      round: task.round,
    });
    busyAgents.add(agent.agentId);
    busyTasks.add(task.id);
    slots -= 1;
  };
  /** Common checks; returns false (and records why) when the task cannot start now. */
  const canStart = (task: Task, role: Role): boolean => {
    if (busyTasks.has(task.id)) return false; // already running: nothing to say
    if (input.alreadyStarted.has(startKey(task.id, role, task.round))) {
      waiting.push({
        taskId: task.id,
        reason: `the ${role} run of round ${task.round} was started before; start it again from Dispatch`,
      });
      return false;
    }
    if (slots <= 0) {
      waiting.push({
        taskId: task.id,
        reason: `the parallel limit (${input.maxParallel}) is reached`,
      });
      return false;
    }
    return true;
  };

  // 2. Reviews.
  for (const task of tasks.filter((t) => t.status === 'review').sort(byStepThenId(graph))) {
    if (task.reviewer && !inPool(task.reviewer)) {
      waiting.push({ taskId: task.id, reason: `${task.reviewer} took the review` });
      continue;
    }
    const authorFam = authorFamily(task)?.toLowerCase() ?? null;
    if (!authorFam) {
      waiting.push({
        taskId: task.id,
        reason: 'the author family is unknown, so no reviewer can be chosen',
      });
      continue;
    }
    if (!canStart(task, 'reviewer')) continue;
    const candidates = task.reviewer
      ? pool.filter((a) => a.agentId === task.reviewer)
      : pool.filter((a) => a.family.toLowerCase() !== authorFam);
    const agent = candidates.find(
      (a) => a.family.toLowerCase() !== authorFam && !busyAgents.has(a.agentId),
    );
    if (agent) take(task, agent, 'reviewer');
    else
      waiting.push({
        taskId: task.id,
        reason: candidates.length
          ? 'every reviewer of another family is busy'
          : `no agent of a family other than "${authorFam}" is allowed`,
      });
  }

  // 3. Repairs: back to the task's own author.
  for (const task of tasks.filter((t) => t.status === 'repair').sort(byStepThenId(graph))) {
    const agent = inPool(task.author);
    if (!agent) {
      waiting.push({
        taskId: task.id,
        reason: `its author ${task.author ?? '(none)'} is not an allowed agent`,
      });
      continue;
    }
    if (!canStart(task, 'repair')) continue;
    if (busyAgents.has(agent.agentId)) {
      waiting.push({ taskId: task.id, reason: `its author ${agent.agentId} is busy` });
      continue;
    }
    take(task, agent, 'repair');
  }

  // 4. Ready tasks, by step.
  // A task with a running run counts as in work even while its file still says `todo`.
  const runningTasks = new Set(input.running.map((r) => r.taskId));
  const inWork = tasks.filter((t) => IN_WORK.has(t.status) || runningTasks.has(t.id));
  const startedNow: Task[] = [];
  for (const task of graph
    .ready()
    .filter((t) => t.kind !== 'epic')
    .sort(byStepThenId(graph))) {
    const clash = [...inWork, ...startedNow].find(
      (other) => other.id !== task.id && taskOverlap(task, other).length > 0,
    );
    if (clash) {
      waiting.push({ taskId: task.id, reason: `its files overlap ${clash.id}` });
      continue;
    }
    if (!canStart(task, 'author')) continue;
    const agent = pool.find((a) => !busyAgents.has(a.agentId));
    if (!agent) {
      waiting.push({ taskId: task.id, reason: 'every allowed agent is busy' });
      continue;
    }
    take(task, agent, 'author');
    startedNow.push(task);
  }

  return { starts, waiting };
}
