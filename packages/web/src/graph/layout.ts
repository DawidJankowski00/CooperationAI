/**
 * Layered left-to-right layout of the dependency graph (main plan §5.3), written for this graph:
 * deterministic, no overlaps by construction, cheap for hundreds of tasks.
 *
 * - Column (layer): the longest chain of dependencies leading to the task (sources at 0).
 * - Row: tasks of an epic stay together; inside that, the barycentre of their neighbours in the
 *   previous column, refined by a few sweeps, so edges cross less.
 * - Epics are not boxes of their own: each epic gets one frame per column around its subtasks,
 *   so a frame never covers a task of another epic.
 */

export interface LayoutTask {
  id: string;
  kind: 'task' | 'epic';
  parent: string | null;
  dependsOn: string[];
}

export interface PlacedNode {
  id: string;
  layer: number;
  row: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PlacedEdge {
  from: string;
  to: string;
  /** SVG path from the right side of `from` to the left side of `to`. */
  path: string;
}

export interface EpicFrame {
  epicId: string;
  layer: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface GraphLayout {
  nodes: PlacedNode[];
  edges: PlacedEdge[];
  frames: EpicFrame[];
  width: number;
  height: number;
}

export const NODE_WIDTH = 220;
export const NODE_HEIGHT = 58;
const COLUMN_GAP = 90;
const ROW_GAP = 18;
const EPIC_GAP = 34;
const FRAME_PAD = 10;
const MARGIN = 24;

/**
 * Edges `dependency → dependent` between drawn tasks. A dependency on an epic stands for its
 * subtasks; dependencies on tasks that do not exist are ignored (the board reports them).
 */
function dependencyEdges(tasks: readonly LayoutTask[]): [string, string][] {
  const drawn = new Map(tasks.filter((t) => t.kind === 'task').map((t) => [t.id, t]));
  const subtasks = new Map<string, string[]>();
  for (const t of drawn.values()) {
    if (t.parent) subtasks.set(t.parent, [...(subtasks.get(t.parent) ?? []), t.id]);
  }
  const edges = new Set<string>();
  for (const t of drawn.values()) {
    for (const dep of t.dependsOn) {
      const sources = drawn.has(dep) ? [dep] : (subtasks.get(dep) ?? []);
      for (const s of sources) if (s !== t.id) edges.add(`${s}\u0000${t.id}`);
    }
  }
  return [...edges].map((e) => e.split('\u0000') as [string, string]);
}

/** Longest path from a source, in edges; tasks in a cycle stop counting where the cycle closes. */
function layers(ids: readonly string[], edges: readonly [string, string][]): Map<string, number> {
  const incoming = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const [from, to] of edges) incoming.get(to)?.push(from);
  const layer = new Map<string, number>();
  const visiting = new Set<string>();
  const visit = (id: string): number => {
    const known = layer.get(id);
    if (known !== undefined) return known;
    if (visiting.has(id)) return 0;
    visiting.add(id);
    let value = 0;
    for (const from of incoming.get(id) ?? []) value = Math.max(value, visit(from) + 1);
    visiting.delete(id);
    layer.set(id, value);
    return value;
  };
  for (const id of ids) visit(id);
  return layer;
}

export function layoutGraph(tasks: readonly LayoutTask[]): GraphLayout {
  const drawn = tasks.filter((t) => t.kind === 'task');
  const ids = drawn.map((t) => t.id);
  const epicOf = new Map(drawn.map((t) => [t.id, t.parent ?? '']));
  const edges = dependencyEdges(tasks);
  const layerOf = layers(ids, edges);
  const columns: string[][] = [];
  for (const id of ids) (columns[layerOf.get(id) ?? 0] ??= []).push(id);
  for (let i = 0; i < columns.length; i++) columns[i] ??= [];

  const preds = new Map<string, string[]>(ids.map((id) => [id, []]));
  const succs = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const [from, to] of edges) {
    preds.get(to)?.push(from);
    succs.get(from)?.push(to);
  }

  // Order inside each column: epic first (so members stay together), then barycentre.
  const position = new Map<string, number>();
  const place = () => columns.forEach((col) => col.forEach((id, i) => position.set(id, i)));
  for (const col of columns)
    col.sort(
      (a, b) => (epicOf.get(a) ?? '').localeCompare(epicOf.get(b) ?? '') || a.localeCompare(b),
    );
  place();
  const barycentre = (id: string, neighbours: Map<string, string[]>) => {
    const list = neighbours.get(id) ?? [];
    return list.length
      ? list.reduce((s, n) => s + (position.get(n) ?? 0), 0) / list.length
      : (position.get(id) ?? 0);
  };
  const sweep = (order: number[], neighbours: Map<string, string[]>) => {
    for (const c of order) {
      const col = columns[c] as string[];
      const key = new Map(col.map((id) => [id, barycentre(id, neighbours)]));
      // Epics keep their members together: an epic block is placed by its members' mean barycentre.
      const epicKey = new Map<string, number>();
      for (const epic of new Set(col.map((id) => epicOf.get(id) ?? ''))) {
        const members = col.filter((id) => (epicOf.get(id) ?? '') === epic);
        epicKey.set(epic, members.reduce((s, id) => s + (key.get(id) ?? 0), 0) / members.length);
      }
      col.sort((a, b) => {
        const ea = epicOf.get(a) ?? '';
        const eb = epicOf.get(b) ?? '';
        if (ea !== eb)
          return (epicKey.get(ea) ?? 0) - (epicKey.get(eb) ?? 0) || ea.localeCompare(eb);
        return (key.get(a) ?? 0) - (key.get(b) ?? 0) || a.localeCompare(b);
      });
      col.forEach((id, i) => position.set(id, i));
    }
  };
  const forward = columns.map((_, i) => i).slice(1);
  const backward = columns
    .map((_, i) => i)
    .reverse()
    .slice(1);
  for (let pass = 0; pass < 4; pass++) {
    sweep(forward, preds);
    sweep(backward, succs);
  }

  // Coordinates: a fixed width per column; rows stacked, with a gap where the epic changes.
  const nodes: PlacedNode[] = [];
  const byId = new Map<string, PlacedNode>();
  let height = 0;
  columns.forEach((col, layer) => {
    let y = MARGIN;
    col.forEach((id, row) => {
      if (row > 0 && epicOf.get(id) !== epicOf.get(col[row - 1] as string)) y += EPIC_GAP;
      const node = {
        id,
        layer,
        row,
        x: MARGIN + layer * (NODE_WIDTH + COLUMN_GAP),
        y,
        width: NODE_WIDTH,
        height: NODE_HEIGHT,
      };
      nodes.push(node);
      byId.set(id, node);
      y += NODE_HEIGHT + ROW_GAP;
    });
    height = Math.max(height, y - ROW_GAP + MARGIN);
  });

  const frames: EpicFrame[] = [];
  columns.forEach((col, layer) => {
    const groups = new Map<string, PlacedNode[]>();
    for (const id of col) {
      const epic = epicOf.get(id) ?? '';
      if (epic) groups.set(epic, [...(groups.get(epic) ?? []), byId.get(id) as PlacedNode]);
    }
    for (const [epicId, members] of groups) {
      const top = Math.min(...members.map((m) => m.y));
      const bottom = Math.max(...members.map((m) => m.y + m.height));
      frames.push({
        epicId,
        layer,
        x: (members[0] as PlacedNode).x - FRAME_PAD,
        y: top - FRAME_PAD - 14,
        width: NODE_WIDTH + 2 * FRAME_PAD,
        height: bottom - top + 2 * FRAME_PAD + 14,
      });
    }
  });

  const placedEdges = edges
    .map(([from, to]): PlacedEdge | null => {
      const a = byId.get(from);
      const b = byId.get(to);
      if (!a || !b) return null;
      const x1 = a.x + a.width;
      const y1 = a.y + a.height / 2;
      const x2 = b.x;
      const y2 = b.y + b.height / 2;
      const bend = Math.max(40, (x2 - x1) / 2);
      return {
        from,
        to,
        path: `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`,
      };
    })
    .filter((e): e is PlacedEdge => e !== null);

  const width = columns.length
    ? MARGIN * 2 + columns.length * NODE_WIDTH + (columns.length - 1) * COLUMN_GAP
    : 0;
  return {
    nodes,
    edges: placedEdges,
    frames,
    width,
    height: Math.max(
      height,
      frames.length ? Math.max(...frames.map((f) => f.y + f.height)) + MARGIN : height,
    ),
  };
}

/** Edges that lie on the critical path (consecutive ids of the path). */
export function criticalEdges(path: readonly string[]): Set<string> {
  const set = new Set<string>();
  for (let i = 1; i < path.length; i++) set.add(`${path[i - 1]}>${path[i]}`);
  return set;
}
