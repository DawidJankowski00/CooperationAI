import { useEffect, useState } from 'react';
import type { AgentCard, Task, TaskStatus } from '@cooperationai/core';
import { useApi } from '../api/use-api.js';
import { useI18n } from '../i18n/i18n.js';
import type { TaskOps } from './use-task-ops.js';

/** What the owner can set directly: the same list as the core's SETTABLE_STATUSES (CA-44). */
const SETTABLE_STATUSES = ['todo', 'in_progress', 'review', 'repair', 'done'] as const;
type SettableStatus = (typeof SETTABLE_STATUSES)[number];
const FAMILIES = ['claude', 'gemini', 'gpt'] as const;

/** The owner's actions on one task, only those its status allows; the server decides in the end. */
export function TaskActions({
  projectId,
  task,
  agents,
  ops,
  withoutHandOff = false,
}: {
  projectId: string;
  task: Task;
  agents: readonly AgentCard[];
  ops: TaskOps;
  /** Leaves out assigning and reserving a reviewer, where the hand-off controls already have them. */
  withoutHandOff?: boolean;
}) {
  const { t } = useI18n();
  const api = useApi();
  const [assigneeInput, setAssigneeInput] = useState(task.assignee ?? '');
  const [reviewerFamilyInput, setReviewerFamilyInput] = useState(task.reviewer_family ?? '');
  const [blockReason, setBlockReason] = useState('');
  const [newStatus, setNewStatus] = useState<SettableStatus | ''>('');
  const [statusReason, setStatusReason] = useState('');
  // Follows the saved value, but keeps what the owner is choosing when only other data changed.
  useEffect(() => setAssigneeInput(task.assignee ?? ''), [task.id, task.assignee]);
  useEffect(
    () => setReviewerFamilyInput(task.reviewer_family ?? ''),
    [task.id, task.reviewer_family],
  );

  const busy = ops.busy !== null;
  const merging = ops.busy === `merge:${task.id}`;
  const act = (job: () => Promise<void>, done: string) =>
    void ops.run(task.id, async () => {
      await job();
      return done;
    });
  const onMerge = () =>
    ops.run(`merge:${task.id}`, async () => {
      const result = await api.mergeTask(projectId, task.id);
      return t('task.merged', { sha: result.sha });
    });

  const canAccept = task.status === 'proposed';
  const canMerge = task.status === 'done' && !task.merged && task.kind !== 'epic';
  const canAssign = !withoutHandOff && task.status === 'todo' && !task.merged;
  const canReserveReviewer =
    !withoutHandOff &&
    (task.status === 'in_progress' || task.status === 'review' || task.status === 'repair') &&
    !task.merged;
  const canRelease =
    task.status === 'in_progress' ||
    task.status === 'repair' ||
    (task.status === 'review' && task.reviewer !== null);
  const canBlock = task.status !== 'blocked' && !task.merged;
  const canUnblock = task.status === 'blocked';
  const canSetStatus = !task.merged && task.kind !== 'epic';
  const statusOptions = SETTABLE_STATUSES.filter((s) => s !== task.status);

  return (
    <div className="task-action-row">
      {canAccept && (
        <button
          type="button"
          disabled={busy}
          onClick={() => act(() => api.acceptTask(projectId, task.id), t('task.accepted'))}
        >
          {t('task.action.accept')}
        </button>
      )}

      {canMerge && (
        <button type="button" disabled={busy} onClick={() => void onMerge()}>
          {merging ? t('task.action.merging') : t('task.action.merge')}
        </button>
      )}

      {canAssign && (
        <form
          className="inline-form"
          onSubmit={(e) => {
            e.preventDefault();
            act(
              () => api.assignTask(projectId, task.id, assigneeInput.trim() || null),
              t('task.assigned'),
            );
          }}
        >
          <label className="field">
            <span>{t('task.action.assignLabel')}</span>
            <select value={assigneeInput} onChange={(e) => setAssigneeInput(e.target.value)}>
              <option value="">{t('task.none')}</option>
              {agents.map((a) => (
                <option key={a.agentId} value={a.agentId}>
                  {a.agentId}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" disabled={busy}>
            {t('task.action.assign')}
          </button>
        </form>
      )}

      {canReserveReviewer && (
        <form
          className="inline-form"
          onSubmit={(e) => {
            e.preventDefault();
            act(
              () =>
                api.reserveReviewerFamily(projectId, task.id, reviewerFamilyInput.trim() || null),
              t('task.reviewerReserved'),
            );
          }}
        >
          <label className="field">
            <span>{t('task.action.reviewerFamilyLabel')}</span>
            <select
              value={reviewerFamilyInput}
              onChange={(e) => setReviewerFamilyInput(e.target.value)}
            >
              <option value="">{t('task.none')}</option>
              {FAMILIES.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" disabled={busy}>
            {t('task.action.reserveReviewer')}
          </button>
        </form>
      )}

      {canRelease && (
        <button
          type="button"
          disabled={busy}
          onClick={() => act(() => api.releaseTask(projectId, task.id), t('task.released'))}
        >
          {t('task.action.release')}
        </button>
      )}

      {canBlock && (
        <form
          className="inline-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!blockReason.trim()) return;
            act(async () => {
              await api.blockTask(projectId, task.id, blockReason.trim());
              setBlockReason('');
            }, t('task.blocked'));
          }}
        >
          <label className="field">
            <span>{t('task.action.blockReasonLabel')}</span>
            <input
              type="text"
              value={blockReason}
              onChange={(e) => setBlockReason(e.target.value)}
            />
          </label>
          <button type="submit" disabled={busy || !blockReason.trim()}>
            {t('task.action.block')}
          </button>
        </form>
      )}

      {canSetStatus && (
        <form
          className="inline-form"
          data-set-status=""
          onSubmit={(e) => {
            e.preventDefault();
            if (!newStatus) return;
            const to = newStatus;
            act(
              async () => {
                await api.setTaskStatus(projectId, task.id, to, statusReason);
                setNewStatus('');
                setStatusReason('');
              },
              t('task.statusChanged', { id: task.id, status: t(`task.statusOption.${to}`) }),
            );
          }}
        >
          <label className="field">
            <span>{t('task.action.setStatusLabel')}</span>
            <select
              value={newStatus}
              onChange={(e) => setNewStatus(e.target.value as SettableStatus | '')}
            >
              <option value="">—</option>
              {statusOptions.map((s) => (
                <option key={s} value={s}>
                  {t(`task.statusOption.${s}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>{t('task.action.setStatusReason')}</span>
            <input
              type="text"
              value={statusReason}
              onChange={(e) => setStatusReason(e.target.value)}
            />
          </label>
          <button type="submit" disabled={busy || !newStatus}>
            {t('task.action.setStatus')}
          </button>
        </form>
      )}

      {canUnblock && (
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            act(
              () => api.unblockTask(projectId, task.id, 'todo' as TaskStatus),
              t('task.unblocked'),
            )
          }
        >
          {t('task.action.unblock')}
        </button>
      )}
    </div>
  );
}
