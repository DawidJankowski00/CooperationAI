import { describe, expect, it } from 'vitest';
import { taskSchema, type Task } from '../tasks/schema.js';
import { estimateDays, TaskGraph } from './graph.js';

const t = (id: string, fields: Partial<Record<string, unknown>> = {}): Task =>
  taskSchema.parse({ id, title: id, status: 'todo', estimate: '1d', ...fields });

const ids = (tasks: readonly Task[]) => tasks.map((task) => task.id);

describe('ready and waiting', () => {
  const graph = new TaskGraph([
    t('CA-01', { status: 'done', merged: 'abc' }),
    t('CA-02', { depends_on: ['CA-01'] }),
    t('CA-03', { depends_on: ['CA-02'] }),
    t('CA-04', { depends_on: ['CA-01'], blocked_by: ['Q1'] }),
    t('CA-05', { status: 'in_progress', depends_on: ['CA-01'] }),
    t('CA-06', { status: 'done', depends_on: ['CA-01'] }),
    t('CA-07', { depends_on: ['CA-06'] }),
  ]);

  it('is ready when todo, every dependency merged and no open question', () => {
    expect(ids(graph.ready())).toEqual(['CA-02']);
  });

  it('waits for an unmerged dependency, also one that is accepted but not merged', () => {
    expect(graph.state('CA-03')).toBe('waiting');
    expect(graph.waits('CA-03')).toEqual({ tasks: ['CA-02'], questions: [] });
    expect(graph.state('CA-07')).toBe('waiting');
  });

  it('waits for an open owner question', () => {
    expect(graph.state('CA-04')).toBe('waiting');
    expect(graph.waits('CA-04')).toEqual({ tasks: [], questions: ['Q1'] });
  });

  it('is ready once the question is answered', () => {
    const answered = new TaskGraph(graph.tasks, { answeredQuestions: new Set(['Q1']) });
    expect(ids(answered.ready())).toEqual(['CA-02', 'CA-04']);
  });

  it('shows the own status of tasks in work and merged tasks as merged', () => {
    expect(graph.state('CA-05')).toBe('in_progress');
    expect(graph.state('CA-06')).toBe('done');
    expect(graph.state('CA-01')).toBe('merged');
  });

  it('counts "spike, not merged" style notes as merged, as before', () => {
    const g = new TaskGraph([
      t('LE-00', { merged: 'spike, not merged' }),
      t('LE-01', { depends_on: ['LE-00'] }),
    ]);
    expect(g.isReady('LE-01')).toBe(true);
  });
});

describe('problems', () => {
  it('reports a missing dependency and keeps the task waiting', () => {
    const graph = new TaskGraph([t('CA-01', { depends_on: ['CA-99'] })]);
    expect(graph.problems).toEqual([
      {
        kind: 'missing_dependency',
        id: 'CA-01',
        dependency: 'CA-99',
        message: 'CA-01 depends on CA-99, which does not exist.',
      },
    ]);
    expect(graph.state('CA-01')).toBe('waiting');
    expect(graph.waits('CA-01').tasks).toEqual(['CA-99']);
  });

  it('reports a cycle with the chain, and keeps its tasks out of ready and the queue', () => {
    const graph = new TaskGraph([
      t('CA-01', { depends_on: ['CA-03'] }),
      t('CA-02', { depends_on: ['CA-01'] }),
      t('CA-03', { depends_on: ['CA-02'] }),
      t('CA-04'),
    ]);
    expect(graph.problems).toEqual([
      {
        kind: 'cycle',
        ids: ['CA-01', 'CA-03', 'CA-02'],
        message: 'These tasks wait for each other: CA-01 → CA-03 → CA-02 → CA-01.',
      },
    ]);
    expect(ids(graph.ready())).toEqual(['CA-04']);
    expect(graph.queue().map(ids)).toEqual([[], ['CA-04']]);
  });

  it('reports a task that depends on itself', () => {
    const graph = new TaskGraph([t('CA-01', { depends_on: ['CA-01'] })]);
    expect(graph.problems.map((p) => p.message)).toEqual([
      'These tasks wait for each other: CA-01 → CA-01.',
    ]);
  });

  it('reports duplicate ids and parents that are missing or not epics', () => {
    const graph = new TaskGraph([
      t('CA-01'),
      t('CA-01'),
      t('CA-02', { parent: 'CA-E9' }),
      t('CA-03', { parent: 'CA-01' }),
    ]);
    expect(graph.problems.map((p) => p.kind)).toEqual([
      'duplicate_id',
      'missing_parent',
      'parent_not_epic',
    ]);
  });
});

describe('epics', () => {
  const tasks = [
    t('CA-E1', { kind: 'epic', estimate: null }),
    t('CA-10', { parent: 'CA-E1', merged: 'a1' }),
    t('CA-11', { parent: 'CA-E1' }),
    t('CA-12', { depends_on: ['CA-E1'] }),
  ];

  it('is merged only when all its subtasks are', () => {
    const graph = new TaskGraph(tasks);
    expect(graph.isMerged('CA-E1')).toBe(false);
    expect(graph.state('CA-12')).toBe('waiting');
    const all = new TaskGraph([
      ...tasks.slice(0, 2),
      t('CA-11', { parent: 'CA-E1', merged: 'b2' }),
      tasks[3] as Task,
    ]);
    expect(all.isMerged('CA-E1')).toBe(true);
    expect(all.isReady('CA-12')).toBe(true);
  });

  it('is never ready and never in the queue itself', () => {
    const graph = new TaskGraph(tasks);
    expect(graph.state('CA-E1')).toBe('waiting');
    expect(graph.queue().map(ids)).toEqual([[], ['CA-11'], ['CA-12']]);
  });

  it('an empty epic is not merged', () => {
    expect(new TaskGraph([t('CA-E1', { kind: 'epic' })]).isMerged('CA-E1')).toBe(false);
  });

  it('a subtask depending on its own epic is a cycle', () => {
    const graph = new TaskGraph([
      t('CA-E1', { kind: 'epic' }),
      t('CA-10', { parent: 'CA-E1', depends_on: ['CA-E1'] }),
    ]);
    expect(graph.problems.map((p) => p.kind)).toEqual(['cycle']);
  });
});

describe('queue and critical path', () => {
  const graph = new TaskGraph([
    t('CA-00', { merged: 'x' }),
    t('CA-01', { status: 'review', depends_on: ['CA-00'], estimate: '1d' }),
    t('CA-02', { depends_on: ['CA-01'], estimate: '1d' }),
    t('CA-03', { depends_on: ['CA-01'], estimate: '0.5d' }),
    t('CA-04', { depends_on: ['CA-02', 'CA-03'], estimate: '1.5d' }),
    t('CA-05', { estimate: null }),
    t('CA-06', { blocked_by: ['Q1'], estimate: '0.5d' }),
  ]);

  it('puts work in progress in step 0, startable work in step 1 and the rest after its dependencies', () => {
    expect(graph.queue().map(ids)).toEqual([
      ['CA-01'],
      ['CA-02', 'CA-03', 'CA-05', 'CA-06'],
      ['CA-04'],
    ]);
    expect(graph.step('CA-00')).toBeUndefined();
  });

  it('finds the longest chain by remaining estimate', () => {
    expect(graph.criticalPath()).toEqual({ ids: ['CA-01', 'CA-02', 'CA-04'], days: 3.5 });
  });

  it('counts a missing estimate as one flagged day', () => {
    expect(estimateDays(t('CA-09', { estimate: null }))).toEqual({ days: 1, missing: true });
    expect(estimateDays(t('CA-09', { estimate: '0.3d' }))).toEqual({ days: 0.3, missing: false });
  });

  it('is empty when everything is merged', () => {
    expect(new TaskGraph([t('CA-01', { merged: 'a' })]).criticalPath()).toEqual({
      ids: [],
      days: 0,
    });
  });
});

describe('proposed tasks', () => {
  const graph = new TaskGraph([
    t('CA-01', { status: 'in_progress', estimate: '1d' }),
    t('CA-06', { status: 'proposed', estimate: '5d' }),
    t('CA-07', { depends_on: ['CA-06'], estimate: '0.5d' }),
    t('CA-08', { estimate: '1.5d' }),
  ]);

  it('stay out of the queue until the owner accepts them', () => {
    expect(graph.step('CA-06')).toBeUndefined();
    expect(graph.queue().map(ids)).toEqual([['CA-01'], ['CA-08'], ['CA-07']]);
  });

  it('do not lengthen the critical path with their unaccepted estimate', () => {
    expect(graph.criticalPath()).toEqual({ ids: ['CA-08'], days: 1.5 });
  });

  it('keep a task that waits for them out of "can start now"', () => {
    expect(graph.state('CA-07')).toBe('waiting');
    expect(graph.step('CA-07')).toBe(2);
  });

  it('a task waiting for a task in a cycle is not in "can start now" either', () => {
    const g = new TaskGraph([
      t('CA-01', { depends_on: ['CA-02'] }),
      t('CA-02', { depends_on: ['CA-01'] }),
      t('CA-03', { depends_on: ['CA-01'] }),
    ]);
    expect(g.step('CA-03')).toBe(2);
  });
});

describe('epics whose parents form a loop', () => {
  it('a self-parented epic is reported as a cycle, not a stack overflow', () => {
    const graph = new TaskGraph([t('CA-E1', { kind: 'epic', parent: 'CA-E1' })]);
    expect(graph.isMerged('CA-E1')).toBe(false);
    expect(graph.state('CA-E1')).toBe('waiting');
    expect(graph.problems.map((p) => p.message)).toEqual([
      'These tasks wait for each other: CA-E1 → CA-E1.',
    ]);
  });

  it('two epics parenting each other are not merged and do not overflow', () => {
    const graph = new TaskGraph([
      t('CA-E1', { kind: 'epic', parent: 'CA-E2' }),
      t('CA-E2', { kind: 'epic', parent: 'CA-E1' }),
      t('CA-10', { parent: 'CA-E1', merged: 'a' }),
    ]);
    expect([graph.isMerged('CA-E1'), graph.isMerged('CA-E2')]).toEqual([false, false]);
    expect(graph.problems.map((p) => p.kind)).toEqual(['cycle']);
  });
});
