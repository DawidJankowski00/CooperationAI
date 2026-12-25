import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import type {
  AgentTaskApprovalSettings,
  InboxAction,
  InboxSnapshot,
  InboxTask,
} from '../api/contract.js';
import { useApi, useLoad } from '../api/use-api.js';
import type { MessageKey } from '../i18n/en.js';
import { useI18n } from '../i18n/i18n.js';

interface InboxPanelProps {
  projectId: string;
  /** Changes when the project changes on disk (live events), to reload the inbox. */
  revision: number;
  /** Called after an action changed tasks, so the rest of the page reloads too. */
  onChanged: () => void;
}

/**
 * What agents created that waits for the owner (main plan §4.5): proposals to accept, edit or
 * reject — one by one or all — and new tasks not seen yet; plus the approval setting.
 */
export function InboxPanel({ projectId, revision, onChanged }: InboxPanelProps) {
  const { t } = useI18n();
  const api = useApi();
  const [own, setOwn] = useState(0);
  const loaded = useLoad(`inbox:${projectId}:${revision}:${own}`, () => api.getInbox(projectId));
  const [snapshot, setSnapshot] = useState<{ projectId: string; data: InboxSnapshot } | null>(null);
  useEffect(() => {
    if (loaded.state === 'ready' && loaded.data) {
      setSnapshot({ projectId, data: loaded.data });
    }
  }, [loaded, projectId]);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** What the owner just chose, shown while it is being saved; dropped when saving fails. */
  const [saving, setSaving] = useState<Partial<AgentTaskApprovalSettings> | null>(null);

  const inbox = snapshot?.projectId === projectId ? snapshot.data : null;
  if (!inbox) return null;

  const run = async (action: InboxAction, ids: string[], done: MessageKey) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const changed = await api.inboxAction(projectId, action, ids);
      setMessage(t(done, { ids: changed.join(', '), count: changed.length }));
      setOwn((n) => n + 1);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const setApproval = async (change: Partial<AgentTaskApprovalSettings>) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    setSaving(change);
    try {
      const agentTasks = await api.setAgentTaskApproval(projectId, change);
      setSnapshot({ projectId, data: { ...inbox, agentTasks } });
      setMessage(t('inbox.settingSaved'));
      setOwn((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(null);
      setBusy(false);
    }
  };

  const taskLink = (task: InboxTask) => (
    <Link to={`/p/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(task.id)}`}>
      <code>{task.id}</code> <strong>{task.title}</strong>
    </Link>
  );
  const meta = (task: InboxTask) =>
    [
      task.kind === 'epic' ? t('inbox.epic') : (task.estimate ?? t('inbox.noEstimate')),
      task.parent ? t('inbox.inEpic', { id: task.parent }) : null,
      task.origin.startsWith('agent:') ? t('inbox.by', { agent: task.origin.slice(6) }) : null,
    ]
      .filter(Boolean)
      .join(' · ');

  const approval = { ...inbox.agentTasks, ...saving };
  const proposedIds = inbox.proposed.map((task) => task.id);
  const newIds = inbox.newFromAgent.map((task) => task.id);

  return (
    <section aria-labelledby="inbox-heading" className="inbox-panel">
      <h2 id="inbox-heading">{t('inbox.heading')}</h2>
      {message && (
        <p className="task-status-msg" role="status" aria-live="polite">
          {message}
        </p>
      )}
      {error && (
        <p className="task-error-msg" role="alert">
          {error}
        </p>
      )}

      {inbox.proposed.length === 0 && inbox.newFromAgent.length === 0 && (
        <p className="muted">{t('inbox.empty')}</p>
      )}

      {inbox.proposed.length > 0 && (
        <div className="inbox-group">
          <div className="inbox-group-head">
            <h3>{t('inbox.proposed', { count: inbox.proposed.length })}</h3>
            <div className="inbox-actions">
              <button
                type="button"
                disabled={busy}
                onClick={() => void run('accept', proposedIds, 'inbox.accepted')}
              >
                {t('inbox.acceptAll')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void run('reject', proposedIds, 'inbox.rejected')}
              >
                {t('inbox.rejectAll')}
              </button>
            </div>
          </div>
          <ul className="inbox-list">
            {inbox.proposed.map((task) => (
              <li key={task.id} data-inbox-task={task.id}>
                <div>
                  {taskLink(task)}
                  <span className="muted">
                    {' · '}
                    {meta(task)}
                  </span>
                </div>
                <div className="inbox-actions">
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={t('inbox.acceptOne', { id: task.id })}
                    onClick={() => void run('accept', [task.id], 'inbox.accepted')}
                  >
                    {t('inbox.accept')}
                  </button>
                  <Link
                    className="button-link"
                    aria-label={t('inbox.editOne', { id: task.id })}
                    to={`/p/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(task.id)}`}
                  >
                    {t('inbox.edit')}
                  </Link>
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={t('inbox.rejectOne', { id: task.id })}
                    onClick={() => void run('reject', [task.id], 'inbox.rejected')}
                  >
                    {t('inbox.reject')}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {inbox.newFromAgent.length > 0 && (
        <div className="inbox-group">
          <div className="inbox-group-head">
            <h3>{t('inbox.newFromAgent', { count: inbox.newFromAgent.length })}</h3>
            <div className="inbox-actions">
              <button
                type="button"
                disabled={busy}
                onClick={() => void run('seen', newIds, 'inbox.markedSeen')}
              >
                {t('inbox.seenAll')}
              </button>
            </div>
          </div>
          <ul className="inbox-list">
            {inbox.newFromAgent.map((task) => (
              <li key={task.id} data-inbox-task={task.id}>
                <div>
                  {taskLink(task)}
                  <span className="muted">
                    {' · '}
                    {meta(task)}
                  </span>
                </div>
                <div className="inbox-actions">
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={t('inbox.seenOne', { id: task.id })}
                    onClick={() => void run('seen', [task.id], 'inbox.markedSeen')}
                  >
                    {t('inbox.seen')}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <fieldset className="inbox-settings">
        <legend>{t('inbox.settings')}</legend>
        <label>
          <input
            type="checkbox"
            checked={approval.requireApproval}
            disabled={busy}
            onChange={(e) => void setApproval({ requireApproval: e.target.checked })}
          />{' '}
          {t('inbox.requireApproval')}
        </label>
        <label>
          <input
            type="checkbox"
            checked={approval.requireApprovalForFirstPlan}
            disabled={busy}
            onChange={(e) => void setApproval({ requireApprovalForFirstPlan: e.target.checked })}
          />{' '}
          {t('inbox.requireApprovalForFirstPlan')}
        </label>
      </fieldset>
    </section>
  );
}
