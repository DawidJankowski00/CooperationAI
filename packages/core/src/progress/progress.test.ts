import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TaskGraph } from '../graph/graph.js';
import { parseTaskFile } from '../tasks/parse.js';
import { taskSchema, type Task } from '../tasks/schema.js';
import { computeProgress, scopeChecklist } from './progress.js';

const t = (id: string, fields: Partial<Record<string, unknown>> = {}): Task =>
  taskSchema.parse({ id, title: id, status: 'todo', estimate: '1d', ...fields });

describe('the JustMakeAwsomeCv plan', () => {
  const folder = join(import.meta.dirname, '../../test-fixtures/le');
  const tasks = readdirSync(folder)
    .filter((name) => name.endsWith('.md'))
    .map((name) => {
      const parsed = parseTaskFile(readFileSync(join(folder, name), 'utf8'), name);
      if (!parsed.ok) throw new Error(JSON.stringify(parsed.problems));
      return parsed.task;
    });
  const graph = new TaskGraph(tasks);
  const progress = computeProgress(graph);

  it('matches its PROGRESS.md: 100 %, 36.3 of 36.3 days, 40 merged', () => {
    expect(progress).toMatchObject({
      totalDays: 36.3,
      mergedDays: 36.3,
      acceptedDays: 36.3,
      percent: 100,
      percentAccepted: 100,
      missingEstimate: [],
    });
    expect(progress.counts.merged).toBe(40);
    expect(graph.problems).toEqual([]);
    expect(graph.queue()).toEqual([]);
  });

  it('gives the same numbers as its progress script while the plan was half done', () => {
    // Same tasks with nothing merged after LE-05: the step layout must follow depends_on.
    const half = tasks.map((task) =>
      Number(task.id.slice(3)) <= 5 ? task : { ...task, status: 'todo' as const, merged: null },
    );
    const g = new TaskGraph(half);
    const p = computeProgress(g);
    const done = half.filter((task) => task.merged !== null);
    expect(p.mergedDays).toBe(
      Math.round(done.reduce((s, task) => s + Number.parseFloat(task.estimate ?? '1'), 0) * 10) /
        10,
    );
    expect(g.isReady('LE-06')).toBe(true); // depends on LE-00 only
    expect(g.state('LE-21')).toBe('waiting');
  });
});

describe('computeProgress', () => {
  const tasks = [
    t('CA-01', { area: 'Core', merged: 'a', estimate: '1d' }),
    t('CA-02', { area: 'Core', status: 'done', estimate: '0.5d' }),
    t('CA-03', { area: 'Web app', status: 'review', estimate: '1.5d' }),
    t('CA-04', { area: 'Web app', estimate: null }),
    t('CA-05', { status: 'blocked', estimate: '1d' }),
    t('CA-06', { status: 'proposed', estimate: '2d' }),
    t('CA-E1', { kind: 'epic', estimate: '9d' }),
    t('CA-07', { parent: 'CA-E1', area: 'Core', merged: 'b', estimate: '1d' }),
    t('CA-08', { parent: 'CA-E1', area: 'Core', depends_on: ['CA-02'], estimate: '1d' }),
  ];
  const progress = computeProgress(new TaskGraph(tasks), { areaOrder: ['Web app', 'Core'] });

  it('counts merged work against all accepted estimates; epics and proposals are not counted', () => {
    // 1 + 0.5 + 1.5 + 1 (missing) + 1 + 1 + 1 = 7 days; merged 1 + 1 = 2; accepted + 0.5.
    expect(progress).toMatchObject({
      totalDays: 7,
      mergedDays: 2,
      acceptedDays: 2.5,
      percent: 29,
      percentAccepted: 36,
      missingEstimate: ['CA-04'],
      proposed: ['CA-06'],
    });
  });

  it('counts tasks per board state', () => {
    expect(progress.counts).toEqual({
      merged: 2,
      done: 1,
      review: 1,
      repair: 0,
      in_progress: 0,
      ready: 1,
      waiting: 1,
      blocked: 1,
      proposed: 0,
    });
  });

  it('groups by area in the configured order, "Other" last', () => {
    expect(progress.areas.map((a) => [a.area, a.totalDays, a.percent, a.ids])).toEqual([
      ['Web app', 2.5, 0, ['CA-03', 'CA-04']],
      ['Core', 3.5, 57, ['CA-01', 'CA-02', 'CA-07', 'CA-08']],
      ['Other', 1, 0, ['CA-05']],
    ]);
  });

  it('gives each epic its own bar from its subtasks', () => {
    expect(progress.epics).toEqual([
      {
        id: 'CA-E1',
        title: 'CA-E1',
        done: false,
        totalDays: 2,
        mergedDays: 1,
        acceptedDays: 1,
        percent: 50,
        percentAccepted: 50,
        ids: ['CA-07', 'CA-08'],
      },
    ]);
  });

  it('is 0 % for an empty plan', () => {
    expect(computeProgress(new TaskGraph([]))).toMatchObject({
      totalDays: 0,
      percent: 0,
      areas: [],
      epics: [],
    });
  });
});

describe('scopeChecklist', () => {
  it('counts the sub-points of the Scope section only', () => {
    const body = [
      '# CA-01 — title',
      '## Goal',
      '- [x] not counted',
      '## Scope',
      '- [x] first',
      '- [ ] second',
      '  * [X] nested, counted',
      '- not a checkbox',
      '## Definition of done',
      '- [ ] not counted',
      '## Review round 1 (antigravity, gemini)',
      '- [ ] not counted',
    ].join('\n');
    expect(scopeChecklist(body)).toEqual({ done: 2, total: 3 });
  });

  it('works with CRLF and gives 0/0 without a Scope section', () => {
    expect(scopeChecklist('## Scope\r\n- [x] a\r\n- [ ] b\r\n')).toEqual({ done: 1, total: 2 });
    expect(scopeChecklist('## Goal\n- [x] a\n')).toEqual({ done: 0, total: 0 });
  });
});

describe('duplicate ids', () => {
  it('list an epic and a proposal once', () => {
    const progress = computeProgress(
      new TaskGraph([
        t('CA-E1', { kind: 'epic' }),
        t('CA-E1', { kind: 'epic' }),
        t('CA-06', { status: 'proposed' }),
        t('CA-06', { status: 'proposed' }),
      ]),
    );
    expect(progress.epics.map((e) => e.id)).toEqual(['CA-E1']);
    expect(progress.proposed).toEqual(['CA-06']);
  });
});
