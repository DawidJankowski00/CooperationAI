import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import type { AgentCard, TaskState } from '@cooperationai/core';
import type { BoardTask, ProgressSnapshot } from '../api/contract.js';
import { useApi, useLoad } from '../api/use-api.js';
import { NotFound } from '../app/common.js';
import { useI18n } from '../i18n/i18n.js';

const COUNT_STATES: readonly TaskState[] = [
  'merged',
  'done',
  'review',
  'repair',
  'in_progress',
  'ready',
  'waiting',
  'blocked',
];

export const CHIP_TONE: Record<TaskState, string> = {
  merged: 'ok',
  done: 'ok',
  review: 'warn',
  repair: 'work',
  in_progress: 'work',
  ready: 'accent',
  waiting: 'wait',
  blocked: 'bad',
  proposed: 'wait',
};

function formatElapsed(lastSeen: string | null, t: ReturnType<typeof useI18n>['t']): string | null {
  if (!lastSeen) return null;
  const ms = Date.now() - Date.parse(lastSeen);
  if (!Number.isFinite(ms) || ms < 0) return null;
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return t('progress.agoJustNow');
  if (minutes < 60) return t('progress.agoMinutes', { minutes });
  return t('progress.agoHours', { hours: Math.floor(minutes / 60) });
}

function cleanQuestionText(text: string): string {
  return text
    .replace(/\*\*/g, '')
    .replace(/^Q\d+\s*[—–-]\s*/, '')
    .trim();
}

export function ProgressPage() {
  const { t } = useI18n();
  const api = useApi();
  const { projectId = '' } = useParams();
  const [revision, setRevision] = useState(0);
  const [liveState, setLiveState] = useState<'live' | 'reconnecting'>('live');

  useEffect(() => {
    if (!projectId) return;
    return api.subscribeEvents(
      projectId,
      () => setRevision((r) => r + 1),
      (status) => setLiveState(status),
    );
  }, [api, projectId]);

  const loaded = useLoad(`progress:${projectId}:${revision}`, () =>
    api.getProgressSnapshot(projectId),
  );
  // Keep showing the previous snapshot during SSE background refreshes to avoid flicker.
  const [snapshot, setSnapshot] = useState<{ projectId: string; data: ProgressSnapshot } | null>(
    null,
  );
  useEffect(() => {
    if (loaded.state === 'ready' && loaded.data) {
      setSnapshot({ projectId, data: loaded.data });
    }
  }, [loaded, projectId]);

  const current = snapshot?.projectId === projectId ? snapshot.data : null;
  // "New from agent" lists only what the owner has not marked as seen (CA-23).
  const inbox = useLoad(`inbox:${projectId}:${revision}`, () => api.getInbox(projectId));
  const unseen =
    inbox.state === 'ready' && inbox.data
      ? new Set(inbox.data.newFromAgent.map((task) => task.id))
      : new Set<string>();

  useEffect(() => {
    if (current) {
      document.title = `${t('progress.title', { name: current.projectName })} · ${t('app.name')}`;
    }
  }, [current, t]);

  if (!current) {
    if (loaded.state === 'loading') return <p role="status">{t('app.loading')}</p>;
    if (loaded.state === 'error')
      return <p role="alert">{t('app.error', { message: loaded.message })}</p>;
    return <NotFound id={projectId} />;
  }

  return <ProgressContent snapshot={current} liveState={liveState} unseen={unseen} />;
}

function ProgressContent({
  snapshot,
  liveState,
  unseen,
}: {
  snapshot: ProgressSnapshot;
  liveState: 'live' | 'reconnecting';
  unseen: ReadonlySet<string>;
}) {
  const { t } = useI18n();
  const { board, progress, agents, notes } = snapshot;
  const byId = new Map(board.tasks.map((task) => [task.id, task]));

  const moveItems: { key: string; text: string }[] = [
    ...board.questions
      .filter((q) => !q.answered)
      .map((q) => ({
        key: `q:${q.id}`,
        text: t('progress.moveQuestion', { id: q.id, text: cleanQuestionText(q.text) }),
      })),
    ...board.tasks
      .filter((task) => task.state === 'done')
      .map((task) => ({
        key: `merge:${task.id}`,
        text: t('progress.moveMerge', { id: task.id, title: task.title }),
      })),
    ...board.tasks
      .filter((task) => task.state === 'blocked')
      .map((task) => ({
        key: `block:${task.id}`,
        text: t('progress.moveBlocked', {
          id: task.id,
          reason: task.blocked_reason || task.title,
        }),
      })),
    ...board.tasks
      .filter((task) => task.state === 'proposed')
      .map((task) => ({
        key: `prop:${task.id}`,
        text: t('progress.moveProposal', {
          id: task.id,
          origin: task.origin ?? '',
          title: task.title,
        }),
      })),
    ...board.tasks
      .filter((task) => unseen.has(task.id))
      .map((task) => ({
        key: `new:${task.id}`,
        text: t('progress.moveNewFromAgent', {
          id: task.id,
          origin: task.origin ?? '',
          title: task.title,
        }),
      })),
    ...board.problems.map((p, i) => ({
      key: `file:${i}:${p.file}:${p.line}`,
      text: t('progress.moveInvalidFile', { file: p.file, line: p.line, reason: p.reason }),
    })),
    ...(snapshot.issueFailures ?? []).map((f) => ({
      key: `issue:${f.issue}`,
      text: t('progress.moveIssueNotClosed', { issue: f.issue, id: f.taskId, reason: f.reason }),
    })),
    ...board.graphProblems.map((p, i) => ({
      key: `graph:${i}:${p.kind}`,
      text: t('progress.moveGraphProblem', { message: p.message }),
    })),
  ];

  return (
    <article className="progress-view">
      <div className="progress-header">
        <h1>{t('progress.title', { name: snapshot.projectName })}</h1>
        <span className="muted" role="status">
          {liveState === 'live' ? t('progress.liveStatus') : t('progress.liveReconnecting')}
        </span>
      </div>

      <section aria-labelledby="progress-agents">
        <h2 id="progress-agents">{t('progress.whoIsDoingWhat')}</h2>
        {agents.length > 0 ? (
          <div className="agent-grid">
            {agents.map((agent) => (
              <AgentStatusCard key={agent.agentId} agent={agent} />
            ))}
          </div>
        ) : (
          <p className="muted">{t('progress.noAgents')}</p>
        )}
      </section>

      <section aria-labelledby="progress-glance">
        <h2 id="progress-glance">{t('progress.atAGlance')}</h2>
        <div className="progress-big">
          <strong>{`${progress.percent}%`}</strong>
          <span className="muted">
            {t('progress.summary', {
              merged: progress.mergedDays,
              total: progress.totalDays,
              accepted: progress.percentAccepted,
            })}
          </span>
        </div>
        <ProgressBar
          percent={progress.percent}
          label={t('progress.barLabel', { percent: progress.percent })}
        />
        <ul className="status-counts">
          {COUNT_STATES.map((state) => (
            <li key={state}>
              <strong>{progress.counts[state]}</strong> {t(`progress.state.${state}`)}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="progress-move">
        <h2 id="progress-move">{t('progress.yourMove')}</h2>
        {moveItems.length > 0 ? (
          <ul className="move-list">
            {moveItems.map((item) => (
              <li key={item.key}>{item.text}</li>
            ))}
          </ul>
        ) : (
          <p className="muted">{t('progress.nothingToDo')}</p>
        )}
      </section>

      <section aria-labelledby="progress-queue">
        <h2 id="progress-queue">{t('progress.queue')}</h2>
        {board.queue.some((step) => step.length > 0) ? (
          board.queue.map((ids, step) =>
            ids.length === 0 ? null : (
              <div key={step} className="queue-step">
                <h3>
                  {step === 0
                    ? t('progress.stepInWork')
                    : step === 1
                      ? t('progress.stepNext')
                      : t('progress.step', { step })}
                </h3>
                <ul className="task-list">
                  {ids.map((id) => {
                    const task = byId.get(id);
                    return task ? <QueueTaskRow key={id} task={task} /> : null;
                  })}
                </ul>
              </div>
            ),
          )
        ) : (
          <p className="muted">{t('progress.queueEmpty')}</p>
        )}
      </section>

      {progress.epics.length > 0 && (
        <section aria-labelledby="progress-epics">
          <h2 id="progress-epics">{t('progress.epics')}</h2>
          <div className="area-table">
            {progress.epics.map((epic) => (
              <div key={epic.id} className="area-row">
                <span className="area-name">
                  <strong>{epic.id}</strong> {epic.title}
                </span>
                <ProgressBar
                  percent={epic.percent}
                  label={t('progress.epicBarLabel', { id: epic.id, percent: epic.percent })}
                />
                <span className="muted area-pct">
                  {t('progress.epicSummary', {
                    percent: epic.percent,
                    merged: epic.mergedDays,
                    total: epic.totalDays,
                  })}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="progress-areas">
        <h2 id="progress-areas">{t('progress.areas')}</h2>
        {progress.areas.length > 0 ? (
          <div className="area-table">
            {progress.areas.map((area) => (
              <div key={area.area} className="area-row">
                <span className="area-name">{area.area}</span>
                <ProgressBar
                  percent={area.percent}
                  label={t('progress.areaBarLabel', { area: area.area, percent: area.percent })}
                />
                <span className="muted area-pct">{`${area.percent}%`}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="muted">{t('progress.noAreas')}</p>
        )}
      </section>

      <section aria-labelledby="progress-notes">
        <h2 id="progress-notes">{t('progress.notes')}</h2>
        {notes.trim() ? (
          <pre className="notes-pre">{notes.trim()}</pre>
        ) : (
          <p className="muted">{t('progress.noNotes')}</p>
        )}
      </section>
    </article>
  );
}

function AgentStatusCard({ agent }: { agent: AgentCard }) {
  const { t } = useI18n();
  const elapsed = formatElapsed(agent.lastSeen, t);
  const workText =
    agent.work.length === 0
      ? t('progress.agentFree')
      : agent.work
          .map((w) =>
            w.activity === 'writing'
              ? t('progress.agentWriting', { id: w.taskId })
              : w.activity === 'fixing'
                ? t('progress.agentFixing', { id: w.taskId })
                : t('progress.agentReviewing', { id: w.taskId }),
          )
          .join(' · ');

  return (
    <div className={`agent-card liveness-${agent.liveness}`}>
      <div className="agent-card-head">
        <strong>{agent.agentId}</strong>
        <span className={`chip chip-${agent.liveness === 'stale' ? 'warn' : 'wait'}`}>
          {t(`progress.liveness.${agent.liveness}`)}
        </span>
      </div>
      <div className="muted">
        {agent.family ?? agent.tool}
        {elapsed ? ` · ${elapsed}` : ''}
      </div>
      <div>{workText}</div>
    </div>
  );
}

function QueueTaskRow({ task }: { task: BoardTask }) {
  const { t } = useI18n();
  const tone = CHIP_TONE[task.state];
  const waitParts: string[] = [];
  if (task.waits.tasks.length > 0) {
    waitParts.push(t('progress.waitsTasks', { tasks: task.waits.tasks.join(', ') }));
  }
  if (task.waits.questions.length > 0) {
    waitParts.push(t('progress.waitsQuestions', { questions: task.waits.questions.join(', ') }));
  }

  return (
    <li className={`task-row tone-${tone}`}>
      <span className="task-id">{task.id}</span>
      <span className="task-title">{task.title}</span>
      <span className={`chip chip-${tone}`}>{t(`progress.state.${task.state}`)}</span>
      <div className="task-meta muted">
        <span>
          {task.estimate
            ? t('progress.estimate', { estimate: task.estimate })
            : t('progress.estimateMissing')}
        </span>
        {task.checklist.total > 0 && (
          <span>
            {' · '}
            {t('progress.checklist', { done: task.checklist.done, total: task.checklist.total })}
          </span>
        )}
        {task.author && (
          <span>
            {' · '}
            {task.author}
          </span>
        )}
        {waitParts.length > 0 && (
          <span>
            {' · '}
            {waitParts.join(' · ')}
          </span>
        )}
      </div>
    </li>
  );
}

export function ProgressBar({ percent, label }: { percent: number; label: string }) {
  const clamped = Math.max(0, Math.min(100, percent));
  return (
    <div
      className="progress-bar"
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
    >
      <span style={{ width: `${clamped}%` }} />
    </div>
  );
}
