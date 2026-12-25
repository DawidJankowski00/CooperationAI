import { buildDesktopDeepLink, headlessStatus } from '@cooperationai/adapters/browser';
import type { Role, Task } from '@cooperationai/core';
import type { DispatchTask, RunRecord, WorkMode } from '../api/contract.js';
import { useApi } from '../api/use-api.js';
import { useI18n } from '../i18n/i18n.js';
import type { TaskOps } from '../task/use-task-ops.js';
import { buildAdapterPrompt, checkAssignmentRules, DISPATCH_ADAPTERS } from './prompts.js';

const FAMILIES = ['claude', 'gemini', 'gpt'] as const;

export interface Pairing {
  agent: string;
  family: string;
  role: Role;
}

/** The role the task needs now, and a tool that may take it. */
export function defaultPairing(task: DispatchTask): Pairing {
  const role: Role =
    task.status === 'review' ? 'reviewer' : task.status === 'repair' ? 'repair' : 'author';
  const preferred =
    role === 'reviewer'
      ? DISPATCH_ADAPTERS.find((a) => a.defaultFamily !== task.author_family)
      : DISPATCH_ADAPTERS.find((a) => a.id === task.assignee);
  const adapter = preferred ?? DISPATCH_ADAPTERS[0];
  return {
    agent: adapter?.id ?? 'claude-code',
    family: adapter?.defaultFamily ?? 'claude',
    role,
  };
}

/** Handing one task to an agent: who and as what, start, open in the app, or copy the prompt. */
export function HandOff({
  projectId,
  projectPath,
  workMode,
  task,
  pairing,
  onPairing,
  others,
  running,
  ops,
}: {
  projectId: string;
  projectPath: string;
  workMode: WorkMode;
  task: DispatchTask;
  pairing: Pairing;
  onPairing: (next: Pairing) => void;
  /** Tasks whose files must not overlap this one. */
  others: readonly Pick<Task, 'id' | 'files'>[];
  running: RunRecord | null;
  ops: TaskOps;
}) {
  const { t, language } = useI18n();
  const api = useApi();
  const busy = ops.busy !== null;
  const check = checkAssignmentRules(task, pairing.role, pairing.family, others);
  const prompt = buildAdapterPrompt(pairing.role, language, {
    agent: pairing.agent,
    family: pairing.family,
    taskId: task.id,
    taskTitle: task.title,
    projectRoot: projectPath,
    worktree: task.worktree,
    workMode,
  });
  const deepLink = buildDesktopDeepLink(pairing.agent, prompt, {
    folder: task.worktree ?? projectPath,
  });
  const adapterLabel =
    DISPATCH_ADAPTERS.find((a) => a.id === pairing.agent)?.label ?? pairing.agent;

  const onApply = () =>
    void ops.run(task.id, async () => {
      if (pairing.role === 'reviewer') {
        await api.reserveReviewerFamily(projectId, task.id, pairing.family);
        return t('dispatch.reservedReviewer', { id: task.id, family: pairing.family });
      }
      await api.assignTask(projectId, task.id, pairing.agent);
      return t('dispatch.assignedAgent', { id: task.id, agent: pairing.agent });
    });
  const onStart = () =>
    void ops.run(task.id, async () => {
      await api.startRun(projectId, {
        taskId: task.id,
        agentId: pairing.agent,
        family: pairing.family,
        role: pairing.role,
        language,
      });
      return t('runs.started', { agent: pairing.agent, taskId: task.id });
    });
  const onStop = (run: RunRecord) =>
    void ops.run(task.id, async () => {
      await api.stopRun(projectId, run.id);
      return t('runs.stopped', { id: run.id });
    });

  return (
    <>
      <div className="dispatch-controls">
        <label className="field">
          <span>{t('dispatch.roleLabel')}</span>
          <select
            value={pairing.role}
            onChange={(e) => onPairing({ ...pairing, role: e.target.value as Role })}
          >
            <option value="author">{t('dispatch.role.author')}</option>
            <option value="reviewer">{t('dispatch.role.reviewer')}</option>
            <option value="repair">{t('dispatch.role.repair')}</option>
          </select>
        </label>

        <label className="field">
          <span>{t('dispatch.agentLabel')}</span>
          <select
            value={pairing.agent}
            onChange={(e) => {
              const adapter = DISPATCH_ADAPTERS.find((a) => a.id === e.target.value);
              onPairing({
                ...pairing,
                agent: e.target.value,
                family: adapter?.defaultFamily ?? pairing.family,
              });
            }}
          >
            {DISPATCH_ADAPTERS.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>{t('dispatch.familyLabel')}</span>
          <select
            value={pairing.family}
            onChange={(e) => onPairing({ ...pairing, family: e.target.value })}
          >
            {FAMILIES.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </label>

        <button type="button" disabled={busy} onClick={onApply}>
          {pairing.role === 'reviewer' ? t('dispatch.applyReviewer') : t('dispatch.applyAssign')}
        </button>

        {running ? (
          <button type="button" disabled={busy} onClick={() => onStop(running)}>
            {ops.busy === task.id ? t('runs.stopping') : t('runs.stop')}
          </button>
        ) : headlessStatus(pairing.agent).startable ? (
          <button type="button" disabled={busy || check.familyConflict !== null} onClick={onStart}>
            {ops.busy === task.id ? t('runs.starting') : t('runs.start')}
          </button>
        ) : (
          <span className="muted" data-start-unavailable={pairing.agent}>
            {t('runs.startUnavailable', { agent: adapterLabel })}
          </span>
        )}
      </div>

      {check.familyConflict && (
        <p className="dispatch-warn-error" role="alert">
          {t('dispatch.familyConflict', {
            family: check.familyConflict.authorFamily,
          })}
        </p>
      )}

      {check.fileOverlaps.length > 0 && (
        <p className="dispatch-warn-overlap" role="status">
          {t('dispatch.fileOverlap', {
            tasks: check.fileOverlaps.map((o) => o.otherId).join(', '),
          })}
        </p>
      )}

      <div className="dispatch-prompt-box">
        <pre className="dispatch-prompt">{prompt}</pre>
        <div className="dispatch-prompt-actions">
          {deepLink.ok && (
            <a
              className="button-link"
              href={deepLink.url}
              aria-label={t('dispatch.openInAppLabel', {
                app: adapterLabel,
                id: task.id,
              })}
            >
              {t('dispatch.openInApp')}
            </a>
          )}
          <button type="button" onClick={() => void ops.copy(prompt)}>
            {t('dispatch.copyPrompt')}
          </button>
          {!deepLink.ok && deepLink.reason === 'too_long' && (
            <span className="muted">{t('dispatch.openInAppTooLong')}</span>
          )}
        </div>
      </div>
    </>
  );
}
