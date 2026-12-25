import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import {
  rolePrompt,
  WORK_MODE_LABELS,
  workModePolicy,
  type Role,
  type WorkMode,
} from '@cooperationai/core/browser';

import {
  type RunLogResponse,
  type RunRecord,
  type RunsSnapshot,
  type TaskDetailSnapshot,
} from '../api/contract.js';
import { useApi, useLoad } from '../api/use-api.js';
import { NotFound } from '../app/common.js';
import { useI18n } from '../i18n/i18n.js';
import { OpsMessages } from './OpsMessages.js';
import { TaskActions } from './TaskActions.js';
import { useTaskOps } from './use-task-ops.js';
import { MarkdownBlocks, splitTaskBody } from './markdown.js';

const FAMILIES = ['claude', 'gemini', 'gpt'] as const;

/** The work mode a task was handed in under, and what it left out (CA-46). */
function handedInUnder(mode: WorkMode, t: ReturnType<typeof useI18n>['t']): string {
  const { review, tests } = workModePolicy(mode);
  const parts: string[] = [WORK_MODE_LABELS[mode]];
  if (!review) parts.push(t('workMode.noReview'));
  if (tests !== 'required') parts.push(t(`workMode.tests.${tests}`));
  return parts.join(' · ');
}

export function TaskPage() {
  const { t, language } = useI18n();
  const api = useApi();
  const { projectId = '', taskId = '' } = useParams();
  const [revision, setRevision] = useState(0);
  const ops = useTaskOps(() => setRevision((r) => r + 1));
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editArea, setEditArea] = useState('');
  const [editEstimate, setEditEstimate] = useState('');
  const [editDepends, setEditDepends] = useState('');
  const [editFiles, setEditFiles] = useState('');
  const [editBody, setEditBody] = useState('');

  useEffect(() => {
    if (!projectId) return;
    return api.subscribeEvents(projectId, () => setRevision((r) => r + 1));
  }, [api, projectId]);

  const loaded = useLoad(`task:${projectId}:${taskId}:${revision}`, () =>
    api.getTaskDetail(projectId, taskId),
  );
  const loadedRuns = useLoad(`task-runs:${projectId}:${taskId}:${revision}`, () =>
    api.getRuns(projectId, taskId),
  );
  const [snapshot, setSnapshot] = useState<{ key: string; data: TaskDetailSnapshot } | null>(null);
  const [runsSnapshot, setRunsSnapshot] = useState<{ key: string; data: RunsSnapshot } | null>(
    null,
  );
  const [runLog, setRunLog] = useState<RunLogResponse | null>(null);
  const key = `${projectId}:${taskId}`;

  useEffect(() => {
    if (loaded.state === 'ready' && loaded.data) {
      setSnapshot({ key, data: loaded.data });
    }
  }, [loaded, key]);
  useEffect(() => {
    if (loadedRuns.state === 'ready' && loadedRuns.data) {
      setRunsSnapshot({ key, data: loadedRuns.data });
    }
  }, [loadedRuns, key]);

  const taskRuns: RunRecord[] = runsSnapshot?.key === key ? runsSnapshot.data.runs : [];
  const latestRun = taskRuns[0] ?? null;

  useEffect(() => {
    if (!projectId || !latestRun) {
      setRunLog(null);
      return;
    }
    let cancelled = false;
    void api
      .getRunLog(projectId, latestRun.id)
      .then((res) => {
        if (!cancelled) setRunLog(res);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [api, projectId, latestRun?.id, revision]);

  const current = snapshot?.key === key ? snapshot.data : null;

  useEffect(() => {
    if (current) {
      document.title = `${t('task.pageTitle', { id: current.task.id, title: current.task.title })} · ${t('app.name')}`;
    }
  }, [current, t]);

  if (!current) {
    if (loaded.state === 'loading') return <p role="status">{t('app.loading')}</p>;
    if (loaded.state === 'error')
      return <p role="alert">{t('app.error', { message: loaded.message })}</p>;
    return <NotFound id={taskId || projectId} />;
  }

  const { task, state, events, agents } = current;
  const rawBody = current.body ?? current.untrustedContent ?? '';
  const sections = splitTaskBody(rawBody);
  const isUntrusted = current.untrustedContent !== undefined;

  const openEditor = () => {
    setEditTitle(task.title);
    setEditArea(task.area ?? '');
    setEditEstimate(task.estimate ?? '');
    setEditDepends(task.depends_on.join(', '));
    setEditFiles(task.files.join(', '));
    setEditBody(rawBody);
    setEditing(true);
  };

  const onSaveEdit = (event: FormEvent) => {
    event.preventDefault();
    void ops.run('edit', async () => {
      await api.editTask(projectId, task.id, {
        title: editTitle.trim(),
        area: editArea.trim() || null,
        estimate: editEstimate.trim() || null,
        depends_on: editDepends
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        files: editFiles
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        body: editBody,
      });
      setEditing(false);
      return t('task.saved');
    });
  };

  const defaultRole: Role =
    task.status === 'review' ? 'reviewer' : task.status === 'repair' ? 'repair' : 'author';
  const promptAgent =
    defaultRole === 'reviewer'
      ? (task.reviewer ?? agents.find((a) => a.family !== task.author_family)?.agentId ?? 'agent')
      : (task.author ?? task.assignee ?? agents[0]?.agentId ?? 'agent');
  const promptFamily =
    defaultRole === 'reviewer'
      ? (task.reviewer_family ??
        agents.find((a) => a.agentId === promptAgent)?.family ??
        FAMILIES.find((f) => f !== task.author_family) ??
        'gemini')
      : (task.author_family ?? agents.find((a) => a.agentId === promptAgent)?.family ?? 'claude');

  const promptText = rolePrompt(defaultRole, language, {
    agent: promptAgent,
    family: promptFamily,
    taskId: task.id,
    taskTitle: task.title,
    projectRoot: current.projectPath,
    worktree: task.worktree,
    workMode: current.workMode,
  });

  return (
    <article className="task-page">
      <header className="task-header">
        <div>
          <p className="muted">
            <Link to={`/p/${encodeURIComponent(projectId)}/progress`}>{t('nav.progress')}</Link>
            {' · '}
            <Link to={`/p/${encodeURIComponent(projectId)}/dispatch`}>{t('nav.dispatch')}</Link>
          </p>
          <h1>
            <code>{task.id}</code> {task.title}
          </h1>
        </div>
        <div className="task-header-badges">
          <span className={`chip status-${state}`}>{t(`progress.state.${state}`)}</span>
          <button type="button" onClick={() => void ops.copy(promptText)}>
            {t('task.copyPrompt')}
          </button>
          <button type="button" onClick={openEditor} disabled={editing}>
            {t('task.edit')}
          </button>
        </div>
      </header>

      <OpsMessages ops={ops} />

      <section aria-labelledby="task-meta-heading">
        <h2 id="task-meta-heading">{t('task.metaHeading')}</h2>
        <dl className="task-meta-grid">
          <dt>{t('task.field.status')}</dt>
          <dd>{task.status}</dd>
          <dt>{t('task.field.area')}</dt>
          <dd>{task.area ?? t('task.none')}</dd>
          <dt>{t('task.field.estimate')}</dt>
          <dd>{task.estimate ?? t('task.none')}</dd>
          <dt>{t('task.field.assignee')}</dt>
          <dd>{task.assignee ?? t('task.none')}</dd>
          <dt>{t('task.field.author')}</dt>
          <dd>
            {task.author
              ? `${task.author}${task.author_family ? ` (${task.author_family})` : ''}`
              : t('task.none')}
          </dd>
          <dt>{t('task.field.reviewer')}</dt>
          <dd>
            {task.reviewer || task.reviewer_family
              ? `${task.reviewer ?? '—'}${task.reviewer_family ? ` (${task.reviewer_family})` : ''}`
              : t('task.none')}
          </dd>
          <dt>{t('task.field.dependsOn')}</dt>
          <dd>
            {task.depends_on.length > 0
              ? task.depends_on.map((dep, idx) => (
                  <span key={dep}>
                    {idx > 0 && ', '}
                    <Link
                      to={`/p/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(dep)}`}
                    >
                      {dep}
                    </Link>
                  </span>
                ))
              : t('task.none')}
          </dd>
          <dt>{t('task.field.files')}</dt>
          <dd>{task.files.length > 0 ? <code>{task.files.join(', ')}</code> : t('task.none')}</dd>
          <dt>{t('task.field.branch')}</dt>
          <dd>{task.branch ? <code>{task.branch}</code> : t('task.none')}</dd>
          <dt>{t('task.field.worktree')}</dt>
          <dd>{task.worktree ? <code>{task.worktree}</code> : t('task.none')}</dd>
          <dt>{t('task.field.round')}</dt>
          <dd>{String(task.round)}</dd>
          {task.merged && (
            <>
              <dt>{t('task.field.merged')}</dt>
              <dd>
                <code>{task.merged}</code>
              </dd>
            </>
          )}
          {task.work_mode && (
            <>
              <dt>{t('task.field.workMode')}</dt>
              <dd data-work-mode={task.work_mode}>{handedInUnder(task.work_mode, t)}</dd>
            </>
          )}
          {task.blocked_reason && (
            <>
              <dt>{t('task.field.blockedReason')}</dt>
              <dd>{task.blocked_reason}</dd>
            </>
          )}
        </dl>
      </section>

      <section aria-labelledby="task-actions-heading" className="task-actions">
        <h2 id="task-actions-heading">{t('task.actionsHeading')}</h2>
        <TaskActions projectId={projectId} task={task} agents={agents} ops={ops} />
      </section>

      {editing && (
        <section aria-labelledby="task-edit-heading" className="task-edit-panel">
          <h2 id="task-edit-heading">{t('task.editHeading')}</h2>
          <form className="stack-form" onSubmit={onSaveEdit}>
            <label className="field">
              <span>{t('task.form.title')}</span>
              <input
                type="text"
                required
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
              />
            </label>
            <label className="field">
              <span>{t('task.form.area')}</span>
              <input type="text" value={editArea} onChange={(e) => setEditArea(e.target.value)} />
            </label>
            <label className="field">
              <span>{t('task.form.estimate')}</span>
              <input
                type="text"
                value={editEstimate}
                onChange={(e) => setEditEstimate(e.target.value)}
              />
            </label>
            <label className="field">
              <span>{t('task.form.dependsOn')}</span>
              <input
                type="text"
                value={editDepends}
                onChange={(e) => setEditDepends(e.target.value)}
              />
            </label>
            <label className="field">
              <span>{t('task.form.files')}</span>
              <input type="text" value={editFiles} onChange={(e) => setEditFiles(e.target.value)} />
            </label>
            <label className="field">
              <span>{t('task.form.body')}</span>
              <textarea rows={10} value={editBody} onChange={(e) => setEditBody(e.target.value)} />
            </label>
            <div className="task-action-row">
              <button type="submit" disabled={ops.busy !== null}>
                {t('task.form.save')}
              </button>
              <button type="button" onClick={() => setEditing(false)}>
                {t('task.form.cancel')}
              </button>
            </div>
          </form>
        </section>
      )}

      <section aria-labelledby="task-runs-heading" className="task-runs-section">
        <h2 id="task-runs-heading">{t('runs.heading')}</h2>
        {latestRun ? (
          <div className="run-card" data-run-id={latestRun.id}>
            <div className="run-card-head">
              <div>
                <strong>{latestRun.agentId}</strong>
                {' · '}
                <span>{t(`dispatch.role.${latestRun.role}`)}</span>
                {' · '}
                <span className={`chip status-${latestRun.status}`}>
                  {t(`runs.status.${latestRun.status}`)}
                </span>
              </div>
              {latestRun.status === 'running' && (
                <button
                  type="button"
                  disabled={ops.busy !== null}
                  onClick={() =>
                    void ops.run('stop', async () => {
                      await api.stopRun(projectId, latestRun.id);
                      return t('runs.stopped', { id: latestRun.id });
                    })
                  }
                >
                  {ops.busy === 'stop' ? t('runs.stopping') : t('runs.stop')}
                </button>
              )}
            </div>
            <p className="muted">{t('runs.logFile', { path: latestRun.logFile })}</p>
            <pre className="run-output-log" role="log" aria-live="polite">
              {runLog?.output || t('runs.outputEmpty')}
            </pre>
          </div>
        ) : (
          <p className="muted">{t('runs.none')}</p>
        )}
      </section>

      <section aria-labelledby="task-body-heading">
        <h2 id="task-body-heading">{t('task.bodyHeading')}</h2>
        {isUntrusted && <p className="muted">{t('task.untrustedNotice')}</p>}
        <MarkdownBlocks text={sections.main} />
      </section>

      <section aria-labelledby="task-log-heading">
        <h2 id="task-log-heading">{t('task.logHeading')}</h2>
        {sections.log ? (
          <MarkdownBlocks text={sections.log} />
        ) : (
          <p className="muted">{t('task.noLog')}</p>
        )}
      </section>

      <section aria-labelledby="task-reviews-heading">
        <h2 id="task-reviews-heading">{t('task.reviewsHeading')}</h2>
        {sections.reviews.length > 0 ? (
          sections.reviews.map((rev) => (
            <div key={rev.heading} className="review-round">
              <h3>{rev.heading}</h3>
              <MarkdownBlocks text={rev.content} />
            </div>
          ))
        ) : (
          <p className="muted">{t('task.noReviews')}</p>
        )}
      </section>

      <section aria-labelledby="task-history-heading">
        <h2 id="task-history-heading">{t('task.historyHeading')}</h2>
        {events.length > 0 ? (
          <ul className="history-list">
            {events.map((ev, idx) => (
              <li key={idx}>
                <code>{ev.at}</code> {' · '} <strong>{ev.actor}</strong> {' · '} {ev.type}
                {ev.from && ev.to ? ` (${ev.from} → ${ev.to})` : ev.to ? ` (${ev.to})` : ''}
                {ev.note ? ` — ${ev.note}` : ''}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">{t('task.noHistory')}</p>
        )}
      </section>
    </article>
  );
}
