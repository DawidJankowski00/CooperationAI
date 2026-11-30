/**
 * Run history and metrics (main plan §13, CA-32): how long each agent took, how runs ended, how
 * often a task's review sent work back, and tokens when the tool reports them.
 *
 * Tokens are read only from the JSON shapes the tools document (checked 2026-11-30); none of them
 * prints a token count in plain text, so they appear only when the owner adds the tool's JSON
 * output flag in the run settings:
 * - Claude Code `-p --output-format json|stream-json`: the `{"type":"result", "usage": {…}}` object
 *   carries the run's cumulative `usage.input_tokens` / `usage.output_tokens`
 *   (https://code.claude.com/docs/en/headless, https://code.claude.com/docs/en/agent-sdk/cost-tracking).
 *   The last such object wins.
 * - Codex `exec --json`: each `{"type":"turn.completed", "usage": {…}}` event carries that turn's
 *   `usage.input_tokens` / `usage.output_tokens`; they are summed
 *   (https://developers.openai.com/codex/noninteractive).
 * - Gemini CLI documents token counts only inside an unspecified `stats` object, so none are read.
 */

import type { RunRecord, RunStatus } from './run-manager.js';

export interface RunTokens {
  input: number;
  output: number;
}

export interface RunHistoryEntry extends RunRecord {
  /** Milliseconds from start to finish (to `now` while running); null when a timestamp is bad. */
  durationMs: number | null;
  tokens: RunTokens | null;
}

export interface RunTotals {
  runs: number;
  succeeded: number;
  failed: number;
  stopped: number;
  running: number;
  /** Sum of the durations of finished runs. */
  totalDurationMs: number;
  /** Average duration of finished runs, null when none finished. */
  averageDurationMs: number | null;
  /** Summed tokens of the runs that report them, null when none does. */
  tokens: RunTokens | null;
}

export interface AgentMetrics extends RunTotals {
  agentId: string;
}

export interface TaskMetrics extends RunTotals {
  taskId: string;
  title: string | null;
  /** The task's review round: how often a review sent it back (null when the task is gone). */
  reviewRounds: number | null;
}

export interface RunHistory {
  runs: RunHistoryEntry[];
  byAgent: AgentMetrics[];
  byTask: TaskMetrics[];
}

export interface HistoryTask {
  id: string;
  title: string;
  round: number;
}

function nonNegativeInt(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;
}

function usageOf(event: Record<string, unknown>): RunTokens | null {
  const usage = event['usage'];
  if (!usage || typeof usage !== 'object') return null;
  const u = usage as Record<string, unknown>;
  const input = nonNegativeInt(u['input_tokens']);
  const output = nonNegativeInt(u['output_tokens']);
  if (input === null || output === null) return null;
  return { input, output };
}

/** Tokens reported in a run's log (see the module comment for the shapes), or null. */
export function parseRunTokens(log: string): RunTokens | null {
  let claudeResult: RunTokens | null = null;
  let codexSum: RunTokens | null = null;
  for (const raw of log.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line.startsWith('{') || !line.endsWith('}')) continue;
    let event: unknown;
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }
    if (!event || typeof event !== 'object' || Array.isArray(event)) continue;
    const obj = event as Record<string, unknown>;
    const usage = usageOf(obj);
    if (!usage) continue;
    if (obj['type'] === 'result') claudeResult = usage;
    else if (obj['type'] === 'turn.completed') {
      codexSum = codexSum
        ? { input: codexSum.input + usage.input, output: codexSum.output + usage.output }
        : usage;
    }
  }
  return claudeResult ?? codexSum;
}

/** Duration of a run in ms: finished − started, or now − started while it runs. */
export function runDurationMs(record: RunRecord, now: Date): number | null {
  const start = Date.parse(record.startedAt);
  const end = record.finishedAt ? Date.parse(record.finishedAt) : now.getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return null;
  return end - start;
}

function totals(entries: readonly RunHistoryEntry[]): RunTotals {
  const count = (status: RunStatus) => entries.filter((e) => e.status === status).length;
  const finished = entries.filter((e) => e.status !== 'running' && e.durationMs !== null);
  const totalDurationMs = finished.reduce((sum, e) => sum + (e.durationMs ?? 0), 0);
  const withTokens = entries.filter((e) => e.tokens !== null);
  return {
    runs: entries.length,
    succeeded: count('succeeded'),
    failed: count('failed'),
    stopped: count('stopped'),
    running: count('running'),
    totalDurationMs,
    averageDurationMs: finished.length ? Math.round(totalDurationMs / finished.length) : null,
    tokens: withTokens.length
      ? withTokens.reduce<RunTokens>(
          (sum, e) => ({
            input: sum.input + (e.tokens?.input ?? 0),
            output: sum.output + (e.tokens?.output ?? 0),
          }),
          { input: 0, output: 0 },
        )
      : null,
  };
}

function groupBy<K extends string>(
  entries: readonly RunHistoryEntry[],
  key: (e: RunHistoryEntry) => K,
): Map<K, RunHistoryEntry[]> {
  const groups = new Map<K, RunHistoryEntry[]>();
  for (const entry of entries) {
    const k = key(entry);
    const list = groups.get(k);
    if (list) list.push(entry);
    else groups.set(k, [entry]);
  }
  return groups;
}

/**
 * Builds the run history: each run with its duration and tokens (newest first), and totals per
 * agent and per task. `readLog` returns a run's log text ('' when there is none).
 */
export function buildRunHistory(
  records: readonly RunRecord[],
  tasks: readonly HistoryTask[],
  readLog: (record: RunRecord) => string,
  now: Date,
): RunHistory {
  const runs: RunHistoryEntry[] = [...records]
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .map((record) => ({
      ...record,
      durationMs: runDurationMs(record, now),
      tokens: parseRunTokens(readLog(record)),
    }));
  const taskById = new Map(tasks.map((t) => [t.id, t]));
  const byAgent = [...groupBy(runs, (e) => e.agentId)]
    .map(([agentId, list]) => ({ agentId, ...totals(list) }))
    .sort((a, b) => b.runs - a.runs || a.agentId.localeCompare(b.agentId));
  const byTask = [...groupBy(runs, (e) => e.taskId)]
    .map(([taskId, list]) => {
      const task = taskById.get(taskId);
      return {
        taskId,
        title: task?.title ?? null,
        reviewRounds: task ? task.round : null,
        ...totals(list),
      };
    })
    .sort((a, b) => a.taskId.localeCompare(b.taskId, 'en', { numeric: true }));
  return { runs, byAgent, byTask };
}
