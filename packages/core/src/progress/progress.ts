import { estimateDays, round1, type TaskGraph, type TaskState } from '../graph/graph.js';
import type { Task } from '../tasks/schema.js';

export interface Share {
  /** Estimated days of the tasks counted. */
  totalDays: number;
  /** Days of merged tasks. */
  mergedDays: number;
  /** Days of accepted tasks: merged, or `done` and waiting for the merge. */
  acceptedDays: number;
  /** mergedDays / totalDays, 0–100, rounded. */
  percent: number;
  /** acceptedDays / totalDays, 0–100, rounded. */
  percentAccepted: number;
  ids: string[];
}

export interface AreaProgress extends Share {
  area: string;
}

export interface EpicProgress extends Share {
  id: string;
  title: string;
  /** All subtasks merged (and there is at least one). */
  done: boolean;
}

export interface Progress extends Share {
  /** Number of counted tasks in each board state. */
  counts: Record<TaskState, number>;
  /** Tasks without an estimate; each counts as 1 day. */
  missingEstimate: string[];
  /** Proposed tasks: shown, not counted until the owner accepts them. */
  proposed: string[];
  areas: AreaProgress[];
  epics: EpicProgress[];
}

export interface ProgressOptions {
  /** Areas listed first, in this order; other areas follow in file order, "Other" last. */
  areaOrder?: readonly string[];
}

export const OTHER_AREA = 'Other';

const STATES: TaskState[] = [
  'merged',
  'done',
  'review',
  'repair',
  'in_progress',
  'ready',
  'waiting',
  'blocked',
  'proposed',
];

/** Counted tasks: real tasks (not epics) that are not just proposed. */
const counted = (task: Task) => task.kind === 'task' && task.status !== 'proposed';

function share(graph: TaskGraph, tasks: readonly Task[]): Share {
  let totalDays = 0;
  let mergedDays = 0;
  let acceptedDays = 0;
  for (const task of tasks) {
    const { days } = estimateDays(task);
    const state = graph.state(task.id);
    totalDays += days;
    if (state === 'merged') mergedDays += days;
    if (state === 'merged' || state === 'done') acceptedDays += days;
  }
  const pct = (part: number) => (totalDays > 0 ? Math.round((100 * part) / totalDays) : 0);
  return {
    totalDays: round1(totalDays),
    mergedDays: round1(mergedDays),
    acceptedDays: round1(acceptedDays),
    percent: pct(mergedDays),
    percentAccepted: pct(acceptedDays),
    ids: tasks.map((t) => t.id),
  };
}

/** Everything the progress page counts (main plan §4.4). */
export function computeProgress(graph: TaskGraph, options: ProgressOptions = {}): Progress {
  // One entry per id: a duplicate id is a graph problem, counted once (the first file).
  const unique = graph.uniqueTasks();
  const tasks = unique.filter(counted);
  const counts = Object.fromEntries(STATES.map((s) => [s, 0])) as Record<TaskState, number>;
  for (const task of tasks) counts[graph.state(task.id)]++;

  const byArea = new Map<string, Task[]>();
  for (const area of options.areaOrder ?? []) byArea.set(area, []);
  for (const task of tasks) {
    const area = task.area?.trim() || OTHER_AREA;
    byArea.set(area, [...(byArea.get(area) ?? []), task]);
  }
  // "Other" (tasks without an area) always comes last.
  const other = byArea.get(OTHER_AREA);
  byArea.delete(OTHER_AREA);
  if (other) byArea.set(OTHER_AREA, other);

  const epics = unique
    .filter((t) => t.kind === 'epic')
    .map((epic): EpicProgress => {
      const subtasks = graph.subtasks(epic.id).filter(counted);
      return {
        id: epic.id,
        title: epic.title,
        done: graph.isMerged(epic.id),
        ...share(graph, subtasks),
      };
    });

  return {
    ...share(graph, tasks),
    counts,
    missingEstimate: tasks.filter((t) => estimateDays(t).missing).map((t) => t.id),
    proposed: unique.filter((t) => t.status === 'proposed').map((t) => t.id),
    areas: [...byArea]
      .filter(([, list]) => list.length > 0)
      .map(([area, list]) => ({ area, ...share(graph, list) })),
    epics,
  };
}

export interface Checklist {
  done: number;
  total: number;
}

/**
 * Counts the sub-points (`- [ ]` / `- [x]`) of the task's *Scope* section, shown as "3/5" on its
 * card. Checklists elsewhere in the body (log, reviews) are not counted.
 */
export function scopeChecklist(body: string): Checklist {
  let inScope = false;
  let done = 0;
  let total = 0;
  for (const line of body.split(/\r?\n/)) {
    const heading = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (heading) {
      inScope = /^scope\b/i.test(heading[2] as string);
      continue;
    }
    if (!inScope) continue;
    const item = /^\s*[-*+]\s+\[([ xX])\]\s/.exec(line);
    if (!item) continue;
    total++;
    if (item[1] !== ' ') done++;
  }
  return { done, total };
}
