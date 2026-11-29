import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseTaskFile } from '@cooperationai/core';
import { criticalEdges, layoutGraph, type GraphLayout, type LayoutTask } from './layout.js';

const task = (id: string, dependsOn: string[] = [], parent: string | null = null): LayoutTask => ({
  id,
  kind: 'task',
  parent,
  dependsOn,
});

/** Every pair of node boxes, and every frame against the nodes outside its epic. */
function overlaps(layout: GraphLayout, epicOf: Map<string, string | null>): string[] {
  const hit = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  const found: string[] = [];
  layout.nodes.forEach((a, i) =>
    layout.nodes.slice(i + 1).forEach((b) => hit(a, b) && found.push(`${a.id}~${b.id}`)),
  );
  for (const frame of layout.frames) {
    for (const node of layout.nodes) {
      if (epicOf.get(node.id) !== frame.epicId && hit(frame, node))
        found.push(`${frame.epicId}#${node.id}`);
    }
  }
  return found;
}

describe('layoutGraph', () => {
  it('puts every task right of all its dependencies', () => {
    const layout = layoutGraph([
      task('A'),
      task('B', ['A']),
      task('C', ['A']),
      task('D', ['B', 'C']),
    ]);
    const at = new Map(layout.nodes.map((n) => [n.id, n]));
    expect([...at.values()].map((n) => [n.id, n.layer])).toEqual([
      ['A', 0],
      ['B', 1],
      ['C', 1],
      ['D', 2],
    ]);
    for (const edge of layout.edges)
      expect((at.get(edge.from)?.x ?? 0) < (at.get(edge.to)?.x ?? 0)).toBe(true);
    expect(layout.edges.map((e) => `${e.from}>${e.to}`).sort()).toEqual([
      'A>B',
      'A>C',
      'B>D',
      'C>D',
    ]);
  });

  it('draws no epic box; a dependency on an epic comes from its subtasks', () => {
    const layout = layoutGraph([
      { id: 'E1', kind: 'epic', parent: null, dependsOn: [] },
      task('A', [], 'E1'),
      task('B', [], 'E1'),
      task('C', ['E1']),
    ]);
    expect(layout.nodes.map((n) => n.id).sort()).toEqual(['A', 'B', 'C']);
    expect(layout.edges.map((e) => `${e.from}>${e.to}`).sort()).toEqual(['A>C', 'B>C']);
    expect(layout.frames).toEqual([expect.objectContaining({ epicId: 'E1', layer: 0 })]);
  });

  it('keeps the members of an epic together, and frames never cover other tasks', () => {
    const tasks = [
      task('X1'),
      task('A1', [], 'E1'),
      task('X2'),
      task('A2', [], 'E1'),
      task('B1', [], 'E2'),
      task('A3', ['A1'], 'E1'),
      task('X3', ['X1']),
      task('B2', ['B1'], 'E2'),
    ];
    const layout = layoutGraph(tasks);
    const col0 = layout.nodes
      .filter((n) => n.layer === 0)
      .sort((a, b) => a.row - b.row)
      .map((n) => n.id);
    const epics = col0.map((id) => tasks.find((t) => t.id === id)?.parent ?? '-');
    // Each epic forms one contiguous run in the column.
    expect(epics.join('')).toMatch(/^(-+|E1+|E2+)*$/);
    expect(new Set(epics.join('').match(/(-+|E1+|E2+)/g)).size).toBe(new Set(epics).size);
    expect(overlaps(layout, new Map(tasks.map((t) => [t.id, t.parent])))).toEqual([]);
  });

  it('survives a cycle and dependencies that do not exist', () => {
    const layout = layoutGraph([task('A', ['B']), task('B', ['A']), task('C', ['Z'])]);
    expect(layout.nodes).toHaveLength(3);
    expect(layout.edges.map((e) => `${e.from}>${e.to}`).sort()).toEqual(['A>B', 'B>A']);
  });

  it('marks the edges of the critical path', () => {
    expect([...criticalEdges(['A', 'B', 'D'])]).toEqual(['A>B', 'B>D']);
    expect([...criticalEdges([])]).toEqual([]);
  });
});

describe('the JustMakeAwsomeCv plan (40 tasks)', () => {
  const folder = join(import.meta.dirname, '../../../core/test-fixtures/le');
  const tasks: LayoutTask[] = readdirSync(folder)
    .filter((n) => n.endsWith('.md'))
    .map((n) => {
      const parsed = parseTaskFile(readFileSync(join(folder, n), 'utf8'), n);
      if (!parsed.ok) throw new Error(n);
      return {
        id: parsed.task.id,
        kind: parsed.task.kind,
        parent: parsed.task.parent,
        dependsOn: parsed.task.depends_on,
      };
    });
  const layout = layoutGraph(tasks);

  it('places all 40 tasks, none overlapping, every edge pointing right', () => {
    expect(layout.nodes).toHaveLength(40);
    expect(overlaps(layout, new Map(tasks.map((t) => [t.id, t.parent])))).toEqual([]);
    const at = new Map(layout.nodes.map((n) => [n.id, n]));
    for (const e of layout.edges)
      expect((at.get(e.from)?.layer ?? 0) < (at.get(e.to)?.layer ?? 0)).toBe(true);
  });

  it('matches the stored layout (snapshot of columns and rows)', async () => {
    const summary = layout.nodes
      .slice()
      .sort((a, b) => a.layer - b.layer || a.row - b.row)
      .map((n) => `${n.layer}:${n.row} ${n.id}`)
      .join('\n');
    await expect(`${summary}\n`).toMatchFileSnapshot('__snapshots__/le-layout.txt');
  });

  it('stays readable with 60+ tasks: a plan of 65 tasks fits without overlaps', () => {
    const big = Array.from({ length: 65 }, (_, i) =>
      task(
        `T-${String(i).padStart(2, '0')}`,
        i === 0 ? [] : [`T-${String(Math.floor((i - 1) / 3)).padStart(2, '0')}`],
        i % 4 === 0 ? 'E1' : null,
      ),
    );
    const l = layoutGraph(big);
    expect(l.nodes).toHaveLength(65);
    expect(overlaps(l, new Map(big.map((t) => [t.id, t.parent])))).toEqual([]);
  });
});
