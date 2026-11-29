import { isMerged, type Task, type TaskStatus } from '../tasks/schema.js';

/**
 * What the board shows for a task: `merged`, `ready` (a `todo` task that can be taken now),
 * `waiting` (a `todo` task with open dependencies or owner questions), or its own status.
 */
export type TaskState = 'merged' | 'ready' | 'waiting' | Exclude<TaskStatus, 'todo'>;

export type GraphProblem =
  | { kind: 'duplicate_id'; id: string; message: string }
  | { kind: 'missing_dependency'; id: string; dependency: string; message: string }
  | { kind: 'cycle'; ids: string[]; message: string }
  | { kind: 'missing_parent'; id: string; parent: string; message: string }
  | { kind: 'parent_not_epic'; id: string; parent: string; message: string };

export interface Waits {
  /** Dependencies that are not merged yet (including missing ones). */
  tasks: string[];
  /** Owner questions in `blocked_by` that are not answered. */
  questions: string[];
}

export interface GraphOptions {
  /**
   * Owner questions that have an answer. A question in `blocked_by` that is not in this set is
   * open. Default: none answered (a question is removed from `blocked_by` once answered).
   */
  answeredQuestions?: ReadonlySet<string>;
}

/** Statuses that count as "in work now" (step 0 of the queue). */
const IN_WORK: readonly TaskStatus[] = ['in_progress', 'review', 'repair', 'done'];

export class TaskGraph {
  readonly tasks: readonly Task[];
  readonly problems: readonly GraphProblem[];
  private readonly byId = new Map<string, Task>();
  private readonly children = new Map<string, Task[]>();
  private readonly answered: ReadonlySet<string>;
  private readonly inCycle = new Set<string>();
  private readonly steps = new Map<string, number>();

  constructor(tasks: readonly Task[], options: GraphOptions = {}) {
    this.tasks = tasks;
    this.answered = options.answeredQuestions ?? new Set();
    const problems: GraphProblem[] = [];

    for (const task of tasks) {
      if (this.byId.has(task.id)) {
        problems.push({
          kind: 'duplicate_id',
          id: task.id,
          message: `${task.id} is used by two task files.`,
        });
        continue;
      }
      this.byId.set(task.id, task);
    }
    for (const task of this.byId.values()) {
      if (task.parent === null) continue;
      const parent = this.byId.get(task.parent);
      if (!parent) {
        problems.push({
          kind: 'missing_parent',
          id: task.id,
          parent: task.parent,
          message: `${task.id} belongs to ${task.parent}, which does not exist.`,
        });
      } else if (parent.kind !== 'epic') {
        problems.push({
          kind: 'parent_not_epic',
          id: task.id,
          parent: task.parent,
          message: `${task.id} belongs to ${task.parent}, which is not an epic.`,
        });
      } else {
        this.children.set(parent.id, [...(this.children.get(parent.id) ?? []), task]);
      }
    }
    for (const task of this.byId.values()) {
      for (const dependency of task.depends_on) {
        if (!this.byId.has(dependency)) {
          problems.push({
            kind: 'missing_dependency',
            id: task.id,
            dependency,
            message: `${task.id} depends on ${dependency}, which does not exist.`,
          });
        }
      }
    }
    for (const cycle of this.findCycles()) {
      for (const id of cycle) this.inCycle.add(id);
      problems.push({
        kind: 'cycle',
        ids: cycle,
        message: `These tasks wait for each other: ${[...cycle, cycle[0]].join(' → ')}.`,
      });
    }
    this.problems = problems;
  }

  get(id: string): Task | undefined {
    return this.byId.get(id);
  }

  /** Every task once, in file order: for a duplicate id, the first file (the others are problems). */
  uniqueTasks(): Task[] {
    return [...this.byId.values()];
  }

  /** The subtasks of an epic, in file order. */
  subtasks(epicId: string): Task[] {
    return this.children.get(epicId) ?? [];
  }

  /**
   * Merged: `merged` is set, or, for an epic, it has subtasks and all of them are merged. Epics
   * whose parents form a loop (reported as a cycle) are not merged.
   */
  isMerged(id: string, visiting: ReadonlySet<string> = new Set()): boolean {
    const task = this.byId.get(id);
    if (!task || visiting.has(id)) return false;
    if (task.kind === 'epic') {
      const subtasks = this.subtasks(id);
      const inner = new Set(visiting).add(id);
      return subtasks.length > 0 && subtasks.every((s) => this.isMerged(s.id, inner));
    }
    return isMerged(task);
  }

  waits(id: string): Waits {
    const task = this.byId.get(id);
    if (!task) return { tasks: [], questions: [] };
    return {
      tasks: task.depends_on.filter((dependency) => !this.isMerged(dependency)),
      questions: task.blocked_by.filter((question) => !this.answered.has(question)),
    };
  }

  state(id: string): TaskState {
    const task = this.byId.get(id);
    if (!task) throw new Error(`Unknown task ${id}.`);
    if (this.isMerged(id)) return 'merged';
    if (task.status !== 'todo') return task.status;
    if (task.kind === 'epic' || this.inCycle.has(id)) return 'waiting';
    const waits = this.waits(id);
    return waits.tasks.length === 0 && waits.questions.length === 0 ? 'ready' : 'waiting';
  }

  isReady(id: string): boolean {
    return this.state(id) === 'ready';
  }

  /** Tasks that can be taken now, in file order. */
  ready(): Task[] {
    return [...this.byId.values()].filter((task) => this.isReady(task.id));
  }

  /**
   * The queue in steps. Step 0: in work now (writing, review, repair, accepted and waiting for the
   * merge). Step 1: can start now, or waits only for owner questions. Step N: right after the
   * last task of step N−1 it depends on. Merged tasks, epics, proposed tasks (not accepted yet)
   * and tasks in a cycle are left out; a task waiting for one of those starts at step 2 at the
   * earliest, since that task would have to be taken first.
   */
  queue(): Task[][] {
    const steps: Task[][] = [];
    for (const task of this.byId.values()) {
      const step = this.step(task.id);
      if (step === undefined) continue;
      (steps[step] ??= []).push(task);
    }
    return Array.from(steps, (tasks) => tasks ?? []);
  }

  /** Whether a task belongs in the queue: an accepted, unmerged task outside any cycle. */
  private inQueue(id: string): boolean {
    const task = this.byId.get(id);
    return (
      task !== undefined &&
      task.kind !== 'epic' &&
      task.status !== 'proposed' &&
      !this.inCycle.has(id) &&
      !this.isMerged(id)
    );
  }

  /** The step of a task in `queue()`, or undefined when it is not in the queue. */
  step(id: string): number | undefined {
    if (!this.inQueue(id)) return undefined;
    const task = this.byId.get(id) as Task;
    const known = this.steps.get(id);
    if (known !== undefined) return known;
    let step = 1;
    if (IN_WORK.includes(task.status)) step = 0;
    else {
      for (const dependency of this.openDependencyTasks(task)) {
        // A dependency outside the queue (proposed, in a cycle) still has to be done first.
        const before = this.step(dependency.id) ?? 1;
        step = Math.max(step, before + 1);
      }
    }
    this.steps.set(id, step);
    return step;
  }

  /**
   * The longest chain of unmerged tasks by remaining estimate (tasks without an estimate count as
   * 1 day), from the first task to start to the last one to finish.
   */
  criticalPath(): { ids: string[]; days: number } {
    const memo = new Map<string, { ids: string[]; days: number }>();
    const longest = (task: Task): { ids: string[]; days: number } => {
      const known = memo.get(task.id);
      if (known) return known;
      let best: { ids: string[]; days: number } = { ids: [], days: 0 };
      for (const dependency of this.openDependencyTasks(task)) {
        // Proposed estimates are not accepted work; cycles have no length.
        if (!this.inQueue(dependency.id)) continue;
        const chain = longest(dependency);
        if (chain.days > best.days) best = chain;
      }
      const result = { ids: [...best.ids, task.id], days: best.days + estimateDays(task).days };
      memo.set(task.id, result);
      return result;
    };
    let best: { ids: string[]; days: number } = { ids: [], days: 0 };
    for (const id of this.byId.keys()) {
      if (this.step(id) === undefined) continue;
      const chain = longest(this.byId.get(id) as Task);
      if (chain.days > best.days) best = chain;
    }
    return { ids: best.ids, days: round1(best.days) };
  }

  /** Unmerged tasks a task waits for, with an epic dependency replaced by its open subtasks. */
  private openDependencyTasks(task: Task): Task[] {
    const result: Task[] = [];
    const add = (id: string, seen: Set<string>) => {
      if (seen.has(id) || this.isMerged(id)) return;
      seen.add(id);
      const dependency = this.byId.get(id);
      if (!dependency) return;
      if (dependency.kind === 'epic') for (const sub of this.subtasks(id)) add(sub.id, seen);
      else result.push(dependency);
    };
    const seen = new Set<string>();
    for (const id of task.depends_on) add(id, seen);
    return result;
  }

  /** Cycles among `depends_on` (an epic dependency counts as a dependency on its subtasks). */
  private findCycles(): string[][] {
    const cycles: string[][] = [];
    const state = new Map<string, 'open' | 'done'>();
    const path: string[] = [];
    const edges = (id: string): string[] => {
      const task = this.byId.get(id);
      if (!task) return [];
      const out = [...task.depends_on];
      if (task.kind === 'epic') out.push(...this.subtasks(id).map((s) => s.id));
      return out.filter((d) => this.byId.has(d));
    };
    const visit = (id: string) => {
      state.set(id, 'open');
      path.push(id);
      for (const next of edges(id)) {
        if (state.get(next) === 'open') cycles.push(path.slice(path.indexOf(next)));
        else if (!state.has(next)) visit(next);
      }
      path.pop();
      state.set(id, 'done');
    };
    for (const id of this.byId.keys()) if (!state.has(id)) visit(id);
    return cycles;
  }
}

/** The estimate in days; a missing estimate counts as 1 day and is flagged. */
export function estimateDays(task: Pick<Task, 'estimate'>): { days: number; missing: boolean } {
  if (task.estimate === null) return { days: 1, missing: true };
  return { days: Number.parseFloat(task.estimate), missing: false };
}

export function round1(days: number): number {
  return Math.round(days * 10) / 10;
}
