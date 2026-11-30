import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import type { RunHistory, RunTokens, RunTotals } from '../api/contract.js';
import { useApi, useLoad } from '../api/use-api.js';
import { NotFound } from '../app/common.js';
import { useI18n, type Language } from '../i18n/i18n.js';

/** Duration as "12 min 30 s" / "45 s" / "1 h 5 min"; "—" when unknown. */
export function formatDuration(ms: number | null): string {
  if (ms === null) return '—';
  const total = Math.round(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return m > 0 ? `${h} h ${m} min` : `${h} h`;
  if (m > 0) return s > 0 ? `${m} min ${s} s` : `${m} min`;
  return `${s} s`;
}

/**
 * Run history (main plan §13, CA-32): how long each agent took, how its runs ended, how often a
 * task's review sent it back, and tokens when the tool reported them — per agent, per task and
 * run by run.
 */
export function RunsPage() {
  const { t, language } = useI18n();
  const api = useApi();
  const { projectId = '' } = useParams();
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!projectId) return;
    return api.subscribeEvents(projectId, () => setRevision((r) => r + 1));
  }, [api, projectId]);

  const loaded = useLoad(`run-history:${projectId}:${revision}`, () =>
    api.getRunHistory(projectId),
  );
  const [snapshot, setSnapshot] = useState<{ projectId: string; data: RunHistory } | null>(null);
  useEffect(() => {
    if (loaded.state === 'ready' && loaded.data) setSnapshot({ projectId, data: loaded.data });
  }, [loaded, projectId]);
  const history = snapshot?.projectId === projectId ? snapshot.data : null;

  useEffect(() => {
    document.title = `${t('runHistory.title')} · ${t('app.name')}`;
  }, [t]);

  if (!history) {
    if (loaded.state === 'loading') return <p role="status">{t('app.loading')}</p>;
    if (loaded.state === 'error')
      return <p role="alert">{t('app.error', { message: loaded.message })}</p>;
    return <NotFound id={projectId} />;
  }

  const number = (n: number) => new Intl.NumberFormat(language).format(n);
  const tokens = (value: RunTokens | null) =>
    value
      ? t('runHistory.tokensValue', { input: number(value.input), output: number(value.output) })
      : '—';
  const results = (row: RunTotals) =>
    [
      row.succeeded ? t('runHistory.count.succeeded', { n: row.succeeded }) : null,
      row.failed ? t('runHistory.count.failed', { n: row.failed }) : null,
      row.stopped ? t('runHistory.count.stopped', { n: row.stopped }) : null,
      row.running ? t('runHistory.count.running', { n: row.running }) : null,
    ]
      .filter(Boolean)
      .join(', ');
  const taskLink = (taskId: string) => (
    <Link to={`/p/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}`}>
      <code>{taskId}</code>
    </Link>
  );

  return (
    <section className="run-history" aria-labelledby="run-history-title">
      <h1 id="run-history-title">{t('runHistory.title')}</h1>
      <p className="muted">{t('runHistory.intro')}</p>

      {history.runs.length === 0 ? (
        <p>{t('runHistory.empty')}</p>
      ) : (
        <>
          <h2 id="run-history-agents">{t('runHistory.byAgent')}</h2>
          <div className="table-scroll">
            <table className="runs-table" aria-labelledby="run-history-agents">
              <thead>
                <tr>
                  <th scope="col">{t('runHistory.col.agent')}</th>
                  <th scope="col">{t('runHistory.col.runs')}</th>
                  <th scope="col">{t('runHistory.col.results')}</th>
                  <th scope="col">{t('runHistory.col.total')}</th>
                  <th scope="col">{t('runHistory.col.average')}</th>
                  <th scope="col">{t('runHistory.col.tokens')}</th>
                </tr>
              </thead>
              <tbody>
                {history.byAgent.map((row) => (
                  <tr key={row.agentId} data-run-agent={row.agentId}>
                    <th scope="row">{row.agentId}</th>
                    <td>{number(row.runs)}</td>
                    <td>{results(row)}</td>
                    <td>{formatDuration(row.totalDurationMs)}</td>
                    <td>{formatDuration(row.averageDurationMs)}</td>
                    <td>{tokens(row.tokens)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h2 id="run-history-tasks">{t('runHistory.byTask')}</h2>
          <div className="table-scroll">
            <table className="runs-table" aria-labelledby="run-history-tasks">
              <thead>
                <tr>
                  <th scope="col">{t('runHistory.col.task')}</th>
                  <th scope="col">{t('runHistory.col.runs')}</th>
                  <th scope="col">{t('runHistory.col.results')}</th>
                  <th scope="col">{t('runHistory.col.reviewRounds')}</th>
                  <th scope="col">{t('runHistory.col.total')}</th>
                  <th scope="col">{t('runHistory.col.tokens')}</th>
                </tr>
              </thead>
              <tbody>
                {history.byTask.map((row) => (
                  <tr key={row.taskId} data-run-task={row.taskId}>
                    <th scope="row">
                      {taskLink(row.taskId)} {row.title ?? t('runHistory.taskGone')}
                    </th>
                    <td>{number(row.runs)}</td>
                    <td>{results(row)}</td>
                    <td>{row.reviewRounds === null ? '—' : number(row.reviewRounds)}</td>
                    <td>{formatDuration(row.totalDurationMs)}</td>
                    <td>{tokens(row.tokens)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h2 id="run-history-runs">{t('runHistory.allRuns')}</h2>
          <div className="table-scroll">
            <table className="runs-table" aria-labelledby="run-history-runs">
              <thead>
                <tr>
                  <th scope="col">{t('runHistory.col.started')}</th>
                  <th scope="col">{t('runHistory.col.task')}</th>
                  <th scope="col">{t('runHistory.col.agent')}</th>
                  <th scope="col">{t('runHistory.col.role')}</th>
                  <th scope="col">{t('runHistory.col.result')}</th>
                  <th scope="col">{t('runHistory.col.duration')}</th>
                  <th scope="col">{t('runHistory.col.tokens')}</th>
                </tr>
              </thead>
              <tbody>
                {history.runs.map((run) => (
                  <tr key={run.id} data-run-id={run.id}>
                    <td>{formatStarted(run.startedAt, language)}</td>
                    <td>{taskLink(run.taskId)}</td>
                    <td>{run.agentId}</td>
                    <td>{t(`dispatch.role.${run.role}`)}</td>
                    <td>
                      <span className={`chip run-${run.status}`}>
                        {t(`runs.status.${run.status}`)}
                      </span>
                    </td>
                    <td>{formatDuration(run.durationMs)}</td>
                    <td>{tokens(run.tokens)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted">{t('runHistory.tokensNote')}</p>
        </>
      )}
    </section>
  );
}

function formatStarted(iso: string, language: Language): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }).format(
    date,
  );
}
