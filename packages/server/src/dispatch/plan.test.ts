import { describe, expect, it } from 'vitest';
import { TaskGraph, taskSchema, type Task } from '@cooperationai/core';
import { planAutoDispatch, startKey, type DispatchPlanInput, type PoolAgent } from './plan.js';

const t = (id: string, fields: Partial<Record<string, unknown>> = {}): Task =>
  taskSchema.parse({ id, title: id, status: 'todo', estimate: '1d', ...fields });

const CLAUDE: PoolAgent = { agentId: 'claude-code', family: 'claude' };
const CODEX: PoolAgent = { agentId: 'codex', family: 'gpt' };
const GEMINI: PoolAgent = { agentId: 'gemini-cli', family: 'gemini' };

function plan(tasks: Task[], over: Partial<DispatchPlanInput> = {}) {
  return planAutoDispatch({
    graph: new TaskGraph(tasks),
    pool: [CLAUDE, CODEX],
    running: [],
    maxParallel: 4,
    alreadyStarted: new Set(),
    ...over,
  });
}

const starts = (p: ReturnType<typeof plan>) =>
  p.starts.map((s) => `${s.taskId}:${s.role}:${s.agentId}`);

describe('auto-dispatch planning (CA-31)', () => {
  it('starts ready tasks by step and leaves waiting ones alone', () => {
    const p = plan([
      t('CA-03', { depends_on: ['CA-01'] }),
      t('CA-02'),
      t('CA-01'),
      t('CA-04', { status: 'in_progress', author: 'someone' }),
    ]);
    expect(starts(p)).toEqual(['CA-01:author:claude-code', 'CA-02:author:codex']);
  });

  it('never starts two tasks whose files overlap, nor one overlapping a task in work', () => {
    const p = plan([
      t('CA-01', { files: ['src/a/**'] }),
      t('CA-02', { files: ['src/a/x.ts'] }),
      t('CA-03', { files: ['src/b/**'] }),
      t('CA-04', {
        files: ['src/b/c.ts'],
        status: 'review',
        author: 'gemini-cli',
        author_family: 'gemini',
      }),
    ]);
    // CA-04 (review) gets a reviewer; CA-01 starts; CA-02 overlaps CA-01; CA-03 overlaps CA-04.
    expect(starts(p)).toEqual(['CA-04:reviewer:claude-code', 'CA-01:author:codex']);
    expect(p.waiting).toEqual([
      { taskId: 'CA-02', reason: 'its files overlap CA-01' },
      { taskId: 'CA-03', reason: 'its files overlap CA-04' },
    ]);
  });

  it('counts a task with a running run as in work, although its file still says todo', () => {
    // Found by the simulation: CA-01's author run had started (file still `todo`), and CA-02,
    // overlapping it, started next to it.
    const p = plan([t('CA-01', { files: ['src/a/**'] }), t('CA-02', { files: ['src/a/x.ts'] })], {
      running: [{ taskId: 'CA-01', agentId: 'claude-code' }],
    });
    expect(p.starts).toEqual([]);
    expect(p.waiting).toEqual([{ taskId: 'CA-02', reason: 'its files overlap CA-01' }]);
  });

  it('gives a review only to another family, and none when the author family is unknown', () => {
    const p = plan(
      [
        t('CA-01', { status: 'review', author: 'claude-code', author_family: 'claude' }),
        t('CA-02', { status: 'review', author: 'mystery-tool' }),
      ],
      { pool: [CLAUDE] },
    );
    expect(p.starts).toEqual([]);
    expect(p.waiting).toEqual([
      { taskId: 'CA-01', reason: 'no agent of a family other than "claude" is allowed' },
      { taskId: 'CA-02', reason: 'the author family is unknown, so no reviewer can be chosen' },
    ]);
    const p2 = plan(
      [t('CA-01', { status: 'review', author: 'claude-code', author_family: 'claude' })],
      {
        pool: [CLAUDE, GEMINI],
      },
    );
    expect(starts(p2)).toEqual(['CA-01:reviewer:gemini-cli']);
    expect(p2.starts[0]?.family).toBe('gemini');
  });

  it('leaves a review taken by an agent outside the pool, and keeps a pooled reviewer for round 2', () => {
    const p = plan([
      t('CA-01', {
        status: 'review',
        author: 'claude-code',
        author_family: 'claude',
        reviewer: 'antigravity',
      }),
      t('CA-02', {
        status: 'review',
        author: 'gemini-cli',
        author_family: 'gemini',
        reviewer: 'codex',
        reviewer_family: 'gpt',
        round: 1,
      }),
    ]);
    expect(starts(p)).toEqual(['CA-02:reviewer:codex']);
    expect(p.waiting).toEqual([{ taskId: 'CA-01', reason: 'antigravity took the review' }]);
  });

  it('sends a repair back to its own author only', () => {
    const p = plan([
      t('CA-01', { status: 'repair', author: 'codex', author_family: 'gpt', round: 1 }),
      t('CA-02', { status: 'repair', author: 'antigravity', author_family: 'gemini', round: 1 }),
    ]);
    expect(starts(p)).toEqual(['CA-01:repair:codex']);
    expect(p.waiting).toEqual([
      { taskId: 'CA-02', reason: 'its author antigravity is not an allowed agent' },
    ]);
  });

  it('never more than one run per agent, per task, or above the parallel limit', () => {
    const tasks = [t('CA-01'), t('CA-02'), t('CA-03')];
    // codex already runs CA-09: only claude-code is free.
    const p = plan(tasks, { running: [{ taskId: 'CA-09', agentId: 'codex' }] });
    expect(starts(p)).toEqual(['CA-01:author:claude-code']);
    expect(p.waiting.map((w) => w.reason)).toEqual([
      'every allowed agent is busy',
      'every allowed agent is busy',
    ]);
    // A running task is not started again.
    expect(starts(plan(tasks, { running: [{ taskId: 'CA-01', agentId: 'someone' }] }))).toEqual([
      'CA-02:author:claude-code',
      'CA-03:author:codex',
    ]);
    // Limit 1 with one run going: nothing starts.
    const full = plan(tasks, { maxParallel: 1, running: [{ taskId: 'CA-09', agentId: 'x' }] });
    expect(full.starts).toEqual([]);
    expect(full.waiting[0]?.reason).toBe('the parallel limit (1) is reached');
  });

  it('starts each (task, role, round) once', () => {
    const p = plan([t('CA-01'), t('CA-02')], {
      alreadyStarted: new Set([startKey('CA-01', 'author', 0)]),
    });
    expect(starts(p)).toEqual(['CA-02:author:claude-code']);
    expect(p.waiting).toEqual([
      {
        taskId: 'CA-01',
        reason: 'the author run of round 0 was started before; start it again from Dispatch',
      },
    ]);
  });

  it('starts nothing with an empty pool', () => {
    expect(plan([t('CA-01')], { pool: [] }).starts).toEqual([]);
  });
});
