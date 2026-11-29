import { authorFamily, type ProjectState, type Task, type TaskState } from '@cooperationai/core';

export interface BoardRow {
  id: string;
  state: TaskState;
  author: string | null;
  reviewer: string | null;
  round: number;
  estimate: string | null;
  waits: string[];
  title: string;
}

export function boardRows(state: ProjectState): BoardRow[] {
  return state.graph.uniqueTasks().map((task) => {
    const waits = state.graph.waits(task.id);
    return {
      id: task.id,
      state: state.graph.state(task.id),
      author: task.author,
      reviewer: task.reviewer,
      round: task.round,
      estimate: task.estimate,
      waits: [...waits.tasks, ...waits.questions],
      title: task.title,
    };
  });
}

/**
 * What waits for one agent, in the order it should do it (tasks/README.md): reviews it holds or
 * can take (another family's work), its repairs, its own work in progress. When nothing waits:
 * the ready tasks it may take (not reserved for someone else).
 */
export function mine(state: ProjectState, agentId: string, family: string | null) {
  const tasks = state.graph
    .uniqueTasks()
    .filter((t) => !state.graph.isMerged(t.id) && t.kind === 'task');
  const reviewable = (t: Task) =>
    t.status === 'review' &&
    (t.reviewer === agentId ||
      (t.reviewer === null &&
        t.author !== agentId &&
        family !== null &&
        authorFamily(t) !== null &&
        authorFamily(t) !== family));
  const waiting = [
    ...tasks.filter(reviewable),
    ...tasks.filter((t) => t.status === 'repair' && t.author === agentId),
    ...tasks.filter((t) => t.status === 'in_progress' && t.author === agentId),
  ];
  if (waiting.length > 0) return { waiting: waiting.map((t) => t.id), canTake: [] as string[] };
  const canTake = state.graph
    .ready()
    .filter((t) => t.assignee === null || t.assignee === agentId)
    .map((t) => t.id);
  return { waiting: [] as string[], canTake };
}

const pad = (text: string, width: number) =>
  text.length >= width ? text : text + ' '.repeat(width - text.length);

/** A plain-text table that reads well in any terminal (no colours, no box characters). */
export function formatTable(rows: BoardRow[]): string {
  const header = ['Id', 'State', 'Author', 'Reviewer', 'Round', 'Est', 'Waits', 'Title'];
  const cells = rows.map((r) => [
    r.id,
    r.state === 'ready' ? 'READY' : r.state,
    r.author ?? '',
    r.reviewer ?? '',
    String(r.round),
    r.estimate ?? '',
    r.waits.join(','),
    r.title,
  ]);
  const widths = header.map((h, i) =>
    Math.max(h.length, ...cells.map((c) => (c[i] as string).length)),
  );
  const line = (values: string[]) =>
    values
      .map((v, i) => (i === values.length - 1 ? v : pad(v, widths[i] as number)))
      .join('  ')
      .trimEnd();
  return (
    [line(header), line(widths.map((w) => '-'.repeat(w))), ...cells.map(line)].join('\n') + '\n'
  );
}

/** Compact few-line output for `coop board --mine <agent> --brief` (used by SessionStart hooks). */
export function formatBrief(
  rows: BoardRow[],
  agentId: string,
  result: { waiting: string[]; canTake: string[] },
): string {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const formatItem = (id: string) => {
    const row = byId.get(id);
    if (!row) return id;
    const state = row.state === 'ready' ? 'READY' : row.state;
    return `${row.id} [${state}] — ${row.title}`;
  };
  if (result.waiting.length > 0) {
    return (
      [
        `CooperationAI — waiting for ${agentId}:`,
        ...result.waiting.map((id) => `- ${formatItem(id)}`),
      ].join('\n') + '\n'
    );
  }
  if (result.canTake.length > 0) {
    return (
      [
        `CooperationAI — nothing waits for ${agentId}; ready to take:`,
        ...result.canTake.map((id) => `- ${formatItem(id)}`),
      ].join('\n') + '\n'
    );
  }
  return `CooperationAI — nothing waits for ${agentId}.\n`;
}
