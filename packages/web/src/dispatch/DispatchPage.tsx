import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import type { DispatchSnapshot, DispatchTask, RunRecord, RunsSnapshot } from '../api/contract.js';
import { useApi, useLoad } from '../api/use-api.js';
import { NotFound } from '../app/common.js';
import { useI18n } from '../i18n/i18n.js';
import { InboxPanel } from './InboxPanel.js';
import { PlanPanel } from './PlanPanel.js';
import { AutoDispatchPanel } from './AutoDispatchPanel.js';
import { WorktreesPanel } from './WorktreesPanel.js';
import { defaultPairing, HandOff, type Pairing } from './HandOff.js';
import { OpsMessages } from '../task/OpsMessages.js';
import { useTaskOps } from '../task/use-task-ops.js';
import { DISPATCH_ADAPTERS } from './prompts.js';

export function DispatchPage() {
  const { t } = useI18n();
  const api = useApi();
  const navigate = useNavigate();
  const { projectId = '' } = useParams();
  const [revision, setRevision] = useState(0);
  const [pairings, setPairings] = useState<Record<string, Pairing>>({});
  const ops = useTaskOps(() => setRevision((r) => r + 1));
  const [maxParallelInput, setMaxParallelInput] = useState('2');
  const [flagsByAgent, setFlagsByAgent] = useState<Record<string, string>>({});

  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newArea, setNewArea] = useState('');
  const [newEstimate, setNewEstimate] = useState('1d');
  const [newDepends, setNewDepends] = useState('');
  const [newFiles, setNewFiles] = useState('');
  const [newGoal, setNewGoal] = useState('');
  const [newScope, setNewScope] = useState('');

  useEffect(() => {
    if (!projectId) return;
    return api.subscribeEvents(projectId, () => setRevision((r) => r + 1));
  }, [api, projectId]);

  const loaded = useLoad(`dispatch:${projectId}:${revision}`, () =>
    api.getDispatchSnapshot(projectId),
  );
  const loadedRuns = useLoad(`dispatch-runs:${projectId}:${revision}`, () =>
    api.getRuns(projectId),
  );
  const [snapshot, setSnapshot] = useState<{ projectId: string; data: DispatchSnapshot } | null>(
    null,
  );
  const [runsSnapshot, setRunsSnapshot] = useState<{
    projectId: string;
    data: RunsSnapshot;
  } | null>(null);
  useEffect(() => {
    if (loaded.state === 'ready' && loaded.data) {
      setSnapshot({ projectId, data: loaded.data });
    }
  }, [loaded, projectId]);
  useEffect(() => {
    if (loadedRuns.state === 'ready' && loadedRuns.data) {
      setRunsSnapshot({ projectId, data: loadedRuns.data });
      setMaxParallelInput(String(loadedRuns.data.config.maxParallel));
      const mapped: Record<string, string> = {};
      for (const a of DISPATCH_ADAPTERS) {
        mapped[a.id] = (loadedRuns.data.config.permissionFlags[a.id] ?? []).join(' ');
      }
      setFlagsByAgent(mapped);
    }
  }, [loadedRuns, projectId]);

  const current = snapshot?.projectId === projectId ? snapshot.data : null;
  const activeRuns: RunRecord[] =
    runsSnapshot?.projectId === projectId
      ? runsSnapshot.data.runs.filter((r) => r.status === 'running')
      : [];

  useEffect(() => {
    if (current) {
      document.title = `${t('dispatch.pageTitle', { name: current.projectName })} · ${t('app.name')}`;
    }
  }, [current, t]);

  if (!current) {
    if (loaded.state === 'loading') return <p role="status">{t('app.loading')}</p>;
    if (loaded.state === 'error')
      return <p role="alert">{t('app.error', { message: loaded.message })}</p>;
    return <NotFound id={projectId} />;
  }

  const actionableTasks = current.tasks.filter(
    (task) =>
      task.kind === 'task' &&
      !task.merged &&
      (task.state === 'ready' || task.status === 'review' || task.status === 'repair'),
  );
  const activeWorkTasks = current.tasks.filter(
    (task) => task.status === 'in_progress' || task.status === 'repair',
  );
  const freeAgents = current.agents.filter((a) => a.work.length === 0);

  const pairingFor = (task: DispatchTask): Pairing => {
    const existing = pairings[task.id];
    if (existing) return existing;
    return defaultPairing(task);
  };

  const updatePairing = (taskId: string, next: Pairing) => {
    setPairings((prev) => ({ ...prev, [taskId]: next }));
  };

  const onSaveRunsSettings = async (event: FormEvent) => {
    event.preventDefault();
    await ops.run('settings', async () => {
      const parsedMax = Number.parseInt(maxParallelInput, 10);
      const permissionFlags: Record<string, string[]> = {};
      for (const a of DISPATCH_ADAPTERS) {
        const parts = (flagsByAgent[a.id] ?? '')
          .split(/\s+/)
          .map((s) => s.trim())
          .filter(Boolean);
        if (parts.length > 0) permissionFlags[a.id] = parts;
      }
      await api.setRunsConfig(projectId, {
        ...(Number.isInteger(parsedMax) ? { maxParallel: parsedMax } : {}),
        permissionFlags,
      });
      return t('runs.settingsSaved');
    });
  };

  const onCreateTask = async (event: FormEvent) => {
    event.preventDefault();
    if (!newTitle.trim()) return;
    await ops.run('new', async () => {
      const created = await api.createTask(projectId, {
        title: newTitle.trim(),
        ...(newArea.trim() ? { area: newArea.trim() } : {}),
        ...(newEstimate.trim() ? { estimate: newEstimate.trim() } : {}),
        ...(newGoal.trim() ? { goal: newGoal.trim() } : {}),
        dependsOn: newDepends
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        files: newFiles
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        scope: newScope
          .split(';')
          .map((s) => s.trim())
          .filter(Boolean),
        definitionOfDone: [],
      });
      setCreating(false);
      setNewTitle('');
      setNewArea('');
      setNewGoal('');
      setNewScope('');
      setNewFiles('');
      setNewDepends('');
      void navigate(`/p/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(created.id)}`);
      return null;
    });
  };

  return (
    <article className="dispatch-page">
      <header className="dispatch-header">
        <div>
          <h1>{t('dispatch.heading')}</h1>
          <p className="muted">{t('dispatch.subtitle')}</p>
        </div>
        <button type="button" onClick={() => setCreating((v) => !v)}>
          {creating ? t('task.form.cancel') : t('dispatch.newTask')}
        </button>
      </header>

      <OpsMessages ops={ops} />

      <InboxPanel
        projectId={projectId}
        revision={revision}
        onChanged={() => setRevision((r) => r + 1)}
      />
      <PlanPanel
        projectPath={current.projectPath}
        firstPlan={current.tasks.length === 0}
        onCopy={ops.copy}
      />

      {creating && (
        <section aria-labelledby="dispatch-new-task-heading" className="task-edit-panel">
          <h2 id="dispatch-new-task-heading">{t('dispatch.newTaskHeading')}</h2>
          <form className="stack-form" onSubmit={(e) => void onCreateTask(e)}>
            <label className="field">
              <span>{t('task.form.title')}</span>
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
              />
            </label>
            <label className="field">
              <span>{t('task.form.area')}</span>
              <input type="text" value={newArea} onChange={(e) => setNewArea(e.target.value)} />
            </label>
            <label className="field">
              <span>{t('task.form.estimate')}</span>
              <input
                type="text"
                value={newEstimate}
                onChange={(e) => setNewEstimate(e.target.value)}
              />
            </label>
            <label className="field">
              <span>{t('task.form.dependsOn')}</span>
              <input
                type="text"
                value={newDepends}
                onChange={(e) => setNewDepends(e.target.value)}
              />
            </label>
            <label className="field">
              <span>{t('task.form.files')}</span>
              <input type="text" value={newFiles} onChange={(e) => setNewFiles(e.target.value)} />
            </label>
            <label className="field">
              <span>{t('task.form.goal')}</span>
              <input type="text" value={newGoal} onChange={(e) => setNewGoal(e.target.value)} />
            </label>
            <label className="field">
              <span>{t('task.form.scope')}</span>
              <input type="text" value={newScope} onChange={(e) => setNewScope(e.target.value)} />
            </label>
            <button type="submit" disabled={ops.busy !== null}>
              {t('dispatch.createTaskSubmit')}
            </button>
          </form>
        </section>
      )}

      <div className="dispatch-grid">
        <section aria-labelledby="dispatch-agents-heading">
          <h2 id="dispatch-agents-heading">{t('dispatch.freeAgentsHeading')}</h2>
          {freeAgents.length > 0 ? (
            <ul className="agent-list">
              {freeAgents.map((agent) => (
                <li key={agent.agentId} className="agent-pill">
                  <strong>{agent.agentId}</strong>
                  {agent.family && <span className="muted">{` (${agent.family})`}</span>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">{t('dispatch.noFreeAgents')}</p>
          )}
        </section>

        <section aria-labelledby="dispatch-tasks-heading">
          <h2 id="dispatch-tasks-heading">{t('dispatch.tasksHeading')}</h2>
          {actionableTasks.length === 0 ? (
            <p className="muted">{t('dispatch.noTasks')}</p>
          ) : (
            <ul className="dispatch-task-list">
              {actionableTasks.map((task) => {
                const pairing = pairingFor(task);
                const otherAuthorTasks = [
                  ...activeWorkTasks,
                  ...actionableTasks.filter(
                    (other) => other.id !== task.id && pairingFor(other).role === 'author',
                  ),
                ];
                return (
                  <li key={task.id} className="dispatch-card" data-dispatch-task={task.id}>
                    <div className="dispatch-card-head">
                      <div>
                        <Link
                          to={`/p/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(task.id)}`}
                        >
                          <code>{task.id}</code> <strong>{task.title}</strong>
                        </Link>
                        {task.author_family && (
                          <span className="muted">
                            {' · '}
                            {t('dispatch.writtenByFamily', { family: task.author_family })}
                          </span>
                        )}
                      </div>
                      <span className={`chip status-${task.state}`}>
                        {t(`progress.state.${task.state}`)}
                      </span>
                    </div>

                    <HandOff
                      projectId={projectId}
                      projectPath={current.projectPath}
                      workMode={current.workMode}
                      task={task}
                      pairing={pairing}
                      onPairing={(next) => updatePairing(task.id, next)}
                      others={otherAuthorTasks}
                      running={activeRuns.find((r) => r.taskId === task.id) ?? null}
                      ops={ops}
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <AutoDispatchPanel projectId={projectId} revision={revision} />
      <WorktreesPanel projectId={projectId} revision={revision} />

      <details className="runs-settings">
        <summary>{t('runs.settingsHeading')}</summary>
        <form className="stack-form" onSubmit={(e) => void onSaveRunsSettings(e)}>
          <label className="field">
            <span>{t('runs.maxParallel')}</span>
            <input
              type="number"
              min={1}
              max={16}
              value={maxParallelInput}
              onChange={(e) => setMaxParallelInput(e.target.value)}
            />
          </label>
          <fieldset className="runs-flags-fieldset">
            <legend>{t('runs.permissionFlags')}</legend>
            <p className="muted">{t('runs.permissionFlagsHint')}</p>
            {DISPATCH_ADAPTERS.map((adapter) => (
              <label key={adapter.id} className="field">
                <span>{adapter.label}</span>
                <input
                  type="text"
                  value={flagsByAgent[adapter.id] ?? ''}
                  onChange={(e) =>
                    setFlagsByAgent((prev) => ({ ...prev, [adapter.id]: e.target.value }))
                  }
                />
              </label>
            ))}
          </fieldset>
          <button type="submit" disabled={ops.busy !== null}>
            {t('runs.saveSettings')}
          </button>
        </form>
      </details>
    </article>
  );
}
