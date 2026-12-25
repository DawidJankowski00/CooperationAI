import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { WORK_MODE_LABELS, workModePolicy } from '@cooperationai/core/browser';
import type {
  DispatchSnapshot,
  DispatchTask,
  ProgressSnapshot,
  RunRecord,
} from '../api/contract.js';
import { useApi, useLoad } from '../api/use-api.js';
import { NotFound } from '../app/common.js';
import { defaultPairing, HandOff, type Pairing } from '../dispatch/HandOff.js';
import { useI18n } from '../i18n/i18n.js';
import { CHIP_TONE, ProgressBar } from '../progress/ProgressPage.js';
import { OpsMessages } from '../task/OpsMessages.js';
import { TaskActions } from '../task/TaskActions.js';
import { useTaskOps, type TaskOps } from '../task/use-task-ops.js';
import { ChecksPanel } from './ChecksPanel.js';
import { cockpitGroups } from './groups.js';

/** How many of the next tasks show before "show all". */
export const NEXT_SHOWN = 5;

interface CockpitData {
  projectId: string;
  progress: ProgressSnapshot;
  dispatch: DispatchSnapshot;
  runs: RunRecord[];
}

/**
 * The project's first page (CA-48): how far it is, what waits for the owner, what is in progress
 * and what comes next. A task opens in place with every action its status allows.
 */
export function CockpitPage() {
  const { t } = useI18n();
  const api = useApi();
  const { projectId = '' } = useParams();
  const [revision, setRevision] = useState(0);
  const [live, setLive] = useState<'live' | 'reconnecting'>('live');
  const refresh = () => setRevision((r) => r + 1);
  const ops = useTaskOps(refresh);

  useEffect(() => {
    if (!projectId) return;
    return api.subscribeEvents(projectId, () => setRevision((r) => r + 1), setLive);
  }, [api, projectId]);

  const loaded = useLoad(
    `cockpit:${projectId}:${revision}`,
    async (): Promise<CockpitData | null> => {
      const [progress, dispatch, runs] = await Promise.all([
        api.getProgressSnapshot(projectId),
        api.getDispatchSnapshot(projectId),
        api.getRuns(projectId),
      ]);
      return progress && dispatch
        ? { projectId, progress, dispatch, runs: runs?.runs ?? [] }
        : null;
    },
  );
  // The previous data stays on the page while a live event reads it again.
  const [data, setData] = useState<CockpitData | null>(null);
  useEffect(() => {
    if (loaded.state === 'ready' && loaded.data) setData(loaded.data);
  }, [loaded]);
  const current = data?.projectId === projectId ? data : null;

  const name = current?.dispatch.projectName;
  useEffect(() => {
    if (name) document.title = `${t('cockpit.title', { name })} · ${t('app.name')}`;
  }, [name, t]);

  if (!current) {
    if (loaded.state === 'loading') return <p role="status">{t('app.loading')}</p>;
    if (loaded.state === 'error')
      return <p role="alert">{t('app.error', { message: loaded.message })}</p>;
    return <NotFound id={projectId} />;
  }
  return (
    <Cockpit
      key={projectId}
      data={current}
      live={live}
      revision={revision}
      ops={ops}
      onChanged={refresh}
    />
  );
}

function Cockpit({
  data,
  live,
  revision,
  ops,
  onChanged,
}: {
  data: CockpitData;
  live: 'live' | 'reconnecting';
  revision: number;
  ops: TaskOps;
  onChanged: () => void;
}) {
  const { t } = useI18n();
  const [openId, setOpenId] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const { projectId, dispatch } = data;
  const { board, progress } = data.progress;
  const base = `/p/${encodeURIComponent(projectId)}`;
  const groups = cockpitGroups(dispatch.tasks, board.queue);
  const next = showAll ? groups.next : groups.next.slice(0, NEXT_SHOWN);
  const openQuestions = board.questions.filter((q) => !q.answered).length;
  const inWork = dispatch.tasks.filter((x) => x.status === 'in_progress' || x.status === 'repair');

  const list = (tasks: readonly DispatchTask[], label: string) => (
    <ul className="task-list" aria-labelledby={label}>
      {tasks.map((task) => (
        <CockpitTask
          key={task.id}
          projectId={projectId}
          dispatch={dispatch}
          task={task}
          others={inWork.filter((x) => x.id !== task.id)}
          running={data.runs.find((r) => r.taskId === task.id && r.status === 'running') ?? null}
          open={openId === task.id}
          onToggle={() => setOpenId((id) => (id === task.id ? null : task.id))}
          ops={ops}
        />
      ))}
    </ul>
  );

  return (
    <article className="cockpit progress-view">
      <div className="progress-header">
        <h1>{t('cockpit.title', { name: dispatch.projectName })}</h1>
        <span className="muted" data-live={live}>
          {live === 'live' ? t('progress.liveStatus') : t('progress.liveReconnecting')}
        </span>
      </div>

      <div className="cockpit-top">
        <div className="cockpit-percent">
          <strong>{`${progress.percent}%`}</strong>
          <ProgressBar
            percent={progress.percent}
            label={t('progress.barLabel', { percent: progress.percent })}
          />
          <Link to={`${base}/progress`}>{t('cockpit.details')}</Link>
        </div>
        <span>
          {t('workMode.title')}:{' '}
          <Link to={`${base}/settings`}>{WORK_MODE_LABELS[dispatch.workMode]}</Link>
        </span>
      </div>

      <div className="cockpit-messages">
        <OpsMessages ops={ops} />
      </div>

      {(groups.owner.length > 0 || openQuestions > 0) && (
        <section aria-labelledby="cockpit-owner">
          <h2 id="cockpit-owner">{t('progress.yourMove')}</h2>
          {openQuestions > 0 && (
            <p>
              <Link to={`${base}/progress`}>{t('cockpit.questions', { n: openQuestions })}</Link>
            </p>
          )}
          {list(groups.owner, 'cockpit-owner')}
        </section>
      )}

      <section aria-labelledby="cockpit-work">
        <h2 id="cockpit-work">{t('cockpit.inProgress')}</h2>
        {groups.work.length > 0 ? (
          list(groups.work, 'cockpit-work')
        ) : (
          <p className="muted">{t('cockpit.nothingInProgress')}</p>
        )}
      </section>

      <section aria-labelledby="cockpit-next">
        <h2 id="cockpit-next">{t('cockpit.next')}</h2>
        {next.length > 0 ? (
          list(next, 'cockpit-next')
        ) : (
          <p className="muted">
            {t('cockpit.nothingNext')} <Link to={`${base}/dispatch`}>{t('dispatch.newTask')}</Link>
          </p>
        )}
        {groups.next.length > NEXT_SHOWN && (
          <button type="button" aria-expanded={showAll} onClick={() => setShowAll((v) => !v)}>
            {showAll ? t('cockpit.showFewer') : t('cockpit.showAll', { n: groups.next.length })}
          </button>
        )}
      </section>

      {workModePolicy(dispatch.workMode).tests !== 'required' && (
        <ChecksPanel projectId={projectId} revision={revision} onChanged={onChanged} />
      )}
    </article>
  );
}

function CockpitTask({
  projectId,
  dispatch,
  task,
  others,
  running,
  open,
  onToggle,
  ops,
}: {
  projectId: string;
  dispatch: DispatchSnapshot;
  task: DispatchTask;
  others: readonly DispatchTask[];
  running: RunRecord | null;
  open: boolean;
  onToggle: () => void;
  ops: TaskOps;
}) {
  const { t } = useI18n();
  // Chosen for one status: when the task moves on, the next role is proposed again.
  const [chosen, setChosen] = useState<{ status: string; pairing: Pairing } | null>(null);
  const pairing = chosen?.status === task.status ? chosen.pairing : defaultPairing(task);
  const tone = CHIP_TONE[task.state];
  const panel = `cockpit-panel-${task.id}`;
  const waits = [...task.waits.tasks, ...task.waits.questions];
  const canHandOff =
    task.kind !== 'epic' &&
    (task.state === 'ready' || task.status === 'review' || task.status === 'repair');

  return (
    <li className={`cockpit-task tone-${tone}`} data-cockpit-task={task.id}>
      <button
        type="button"
        className="cockpit-task-head"
        aria-expanded={open}
        aria-controls={panel}
        onClick={onToggle}
      >
        <span className="task-id">{task.id}</span>
        <span className="task-title">{task.title}</span>
        <span className={`chip chip-${tone}`}>{t(`progress.state.${task.state}`)}</span>
        <span className="task-meta muted">
          {[
            task.estimate ? t('progress.estimate', { estimate: task.estimate }) : null,
            task.author ?? (task.assignee ? t('cockpit.for', { agent: task.assignee }) : null),
            task.reviewer ? t('cockpit.reviewer', { agent: task.reviewer }) : null,
            waits.length > 0 ? t('progress.waitsTasks', { tasks: waits.join(', ') }) : null,
            running ? t('cockpit.running', { agent: running.agentId }) : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </button>
      {open && (
        <div id={panel} className="cockpit-panel" role="group" aria-label={task.id}>
          {task.blocked_reason && <p>{task.blocked_reason}</p>}
          <p>
            <Link to={`/p/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(task.id)}`}>
              {t('cockpit.openTask')}
            </Link>
          </p>
          {canHandOff && (
            <HandOff
              projectId={projectId}
              projectPath={dispatch.projectPath}
              workMode={dispatch.workMode}
              task={task}
              pairing={pairing}
              onPairing={(next) => setChosen({ status: task.status, pairing: next })}
              others={others}
              running={running}
              ops={ops}
            />
          )}
          <TaskActions
            projectId={projectId}
            task={task}
            agents={dispatch.agents}
            ops={ops}
            withoutHandOff={canHandOff}
          />
        </div>
      )}
    </li>
  );
}
