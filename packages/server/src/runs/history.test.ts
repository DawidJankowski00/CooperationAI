import { describe, expect, it } from 'vitest';
import { buildRunHistory, parseRunTokens, runDurationMs } from './history.js';
import type { RunRecord } from './run-manager.js';

function record(over: Partial<RunRecord> & Pick<RunRecord, 'id'>): RunRecord {
  return {
    projectId: 'demo',
    taskId: 'CA-01',
    agentId: 'claude-code',
    family: 'claude',
    role: 'author',
    command: 'claude',
    args: ['-p'],
    cwd: '/tmp/demo',
    pid: null,
    status: 'succeeded',
    startedAt: '2026-11-30T10:00:00.000Z',
    finishedAt: '2026-11-30T10:01:00.000Z',
    exitCode: 0,
    logFile: `.coop/runs/${over.id}.log`,
    ...over,
  };
}

// Documented shapes (see history.ts): Claude Code's result object, Codex's turn.completed events.
const CLAUDE_STREAM_LOG = [
  'Working on CA-01…',
  '{"type":"assistant","message":{"usage":{"input_tokens":5,"output_tokens":1}}}',
  '{"type":"result","subtype":"success","result":"done","usage":{"input_tokens":1200,"output_tokens":340,"cache_read_input_tokens":9000}}',
].join('\n');
const CODEX_JSON_LOG = [
  '{"type":"thread.started","thread_id":"t1"}',
  '{"type":"turn.completed","usage":{"input_tokens":24763,"cached_input_tokens":24448,"output_tokens":122}}',
  '{"type":"turn.completed","usage":{"input_tokens":237,"cached_input_tokens":0,"output_tokens":78}}',
].join('\r\n');

describe('run tokens (CA-32)', () => {
  it("reads Claude Code's result usage and sums Codex turns", () => {
    expect(parseRunTokens(CLAUDE_STREAM_LOG)).toEqual({ input: 1200, output: 340 });
    expect(parseRunTokens(CODEX_JSON_LOG)).toEqual({ input: 25000, output: 200 });
  });

  it('reports no tokens for plain text, other events, or malformed usage', () => {
    expect(parseRunTokens('Done. Used about 2000 tokens.\n')).toBeNull();
    expect(
      parseRunTokens('{"type":"assistant","usage":{"input_tokens":5,"output_tokens":1}}'),
    ).toBeNull();
    expect(
      parseRunTokens('{"type":"result","usage":{"input_tokens":-1,"output_tokens":3}}'),
    ).toBeNull();
    expect(
      parseRunTokens('{"type":"result","usage":{"input_tokens":"9","output_tokens":3}}'),
    ).toBeNull();
    expect(parseRunTokens('{"type":"result", broken')).toBeNull();
    expect(parseRunTokens('')).toBeNull();
  });
});

describe('run durations (CA-32)', () => {
  it('measures finished runs, running runs up to now, and refuses bad timestamps', () => {
    const now = new Date('2026-11-30T10:05:00.000Z');
    expect(runDurationMs(record({ id: 'a' }), now)).toBe(60_000);
    expect(
      runDurationMs(record({ id: 'b', status: 'running', finishedAt: null, exitCode: null }), now),
    ).toBe(300_000);
    expect(runDurationMs(record({ id: 'c', startedAt: 'not a date' }), now)).toBeNull();
    expect(
      runDurationMs(record({ id: 'd', finishedAt: '2026-11-30T09:00:00.000Z' }), now),
    ).toBeNull();
  });
});

describe('run history (CA-32 DoD: numbers on fixture runs)', () => {
  it('lists runs newest first and totals them per agent and per task', () => {
    const now = new Date('2026-11-30T12:00:00.000Z');
    const records: RunRecord[] = [
      // CA-01: Claude author 60 s ok, Codex reviewer 30 s failed, Claude author again 90 s ok.
      record({
        id: 'r1',
        startedAt: '2026-11-30T10:00:00.000Z',
        finishedAt: '2026-11-30T10:01:00.000Z',
      }),
      record({
        id: 'r2',
        agentId: 'codex',
        family: 'gpt',
        role: 'reviewer',
        status: 'failed',
        exitCode: 1,
        startedAt: '2026-11-30T10:10:00.000Z',
        finishedAt: '2026-11-30T10:10:30.000Z',
      }),
      record({
        id: 'r3',
        startedAt: '2026-11-30T10:20:00.000Z',
        finishedAt: '2026-11-30T10:21:30.000Z',
      }),
      // CA-02: Codex stopped after 10 s; a Claude run still going (started 11:59:00).
      record({
        id: 'r4',
        taskId: 'CA-02',
        agentId: 'codex',
        family: 'gpt',
        status: 'stopped',
        exitCode: null,
        startedAt: '2026-11-30T11:00:00.000Z',
        finishedAt: '2026-11-30T11:00:10.000Z',
      }),
      record({
        id: 'r5',
        taskId: 'CA-02',
        status: 'running',
        finishedAt: null,
        exitCode: null,
        startedAt: '2026-11-30T11:59:00.000Z',
      }),
      // A run of a task file that no longer exists.
      record({
        id: 'r6',
        taskId: 'CA-09',
        startedAt: '2026-11-30T09:00:00.000Z',
        finishedAt: '2026-11-30T09:00:20.000Z',
      }),
    ];
    const logs: Record<string, string> = {
      r1: CLAUDE_STREAM_LOG,
      r2: CODEX_JSON_LOG,
      r3: 'plain text',
    };
    const history = buildRunHistory(
      records,
      [
        { id: 'CA-01', title: 'Progress view', round: 2 },
        { id: 'CA-02', title: 'Graph', round: 0 },
      ],
      (r) => logs[r.id] ?? '',
      now,
    );

    expect(history.runs.map((r) => r.id)).toEqual(['r5', 'r4', 'r3', 'r2', 'r1', 'r6']);
    expect(history.runs.find((r) => r.id === 'r5')?.durationMs).toBe(60_000);
    expect(history.runs.find((r) => r.id === 'r1')?.tokens).toEqual({ input: 1200, output: 340 });
    expect(history.runs.find((r) => r.id === 'r3')?.tokens).toBeNull();

    expect(history.byAgent).toEqual([
      {
        agentId: 'claude-code',
        runs: 4,
        succeeded: 3,
        failed: 0,
        stopped: 0,
        running: 1,
        // r1 60 s + r3 90 s + r6 20 s; the running r5 is not counted.
        totalDurationMs: 170_000,
        averageDurationMs: 56_667,
        tokens: { input: 1200, output: 340 },
      },
      {
        agentId: 'codex',
        runs: 2,
        succeeded: 0,
        failed: 1,
        stopped: 1,
        running: 0,
        totalDurationMs: 40_000,
        averageDurationMs: 20_000,
        tokens: { input: 25000, output: 200 },
      },
    ]);

    expect(history.byTask).toEqual([
      {
        taskId: 'CA-01',
        title: 'Progress view',
        reviewRounds: 2,
        runs: 3,
        succeeded: 2,
        failed: 1,
        stopped: 0,
        running: 0,
        totalDurationMs: 180_000,
        averageDurationMs: 60_000,
        tokens: { input: 26200, output: 540 },
      },
      {
        taskId: 'CA-02',
        title: 'Graph',
        reviewRounds: 0,
        runs: 2,
        succeeded: 0,
        failed: 0,
        stopped: 1,
        running: 1,
        totalDurationMs: 10_000,
        averageDurationMs: 10_000,
        tokens: null,
      },
      {
        taskId: 'CA-09',
        title: null,
        reviewRounds: null,
        runs: 1,
        succeeded: 1,
        failed: 0,
        stopped: 0,
        running: 0,
        totalDurationMs: 20_000,
        averageDurationMs: 20_000,
        tokens: null,
      },
    ]);
  });
});
