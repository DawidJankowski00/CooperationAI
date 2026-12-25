import { useEffect, useState } from 'react';
import type { AgentTaskApprovalSettings } from '../api/contract.js';
import { useApi, useLoad } from '../api/use-api.js';
import { useI18n } from '../i18n/i18n.js';

/** Whether tasks created by agents wait for the owner (main plan §4.5). */
export function AgentTasksPanel({ projectId, revision }: { projectId: string; revision: number }) {
  const { t } = useI18n();
  const api = useApi();
  const loaded = useLoad(`settings-inbox:${projectId}:${revision}`, () => api.getInbox(projectId));
  const [saved, setSaved] = useState<AgentTaskApprovalSettings | null>(null);
  useEffect(() => {
    if (loaded.state === 'ready' && loaded.data) setSaved(loaded.data.agentTasks);
  }, [loaded]);
  /** What the owner just chose, shown while it is being saved; dropped when saving fails. */
  const [saving, setSaving] = useState<Partial<AgentTaskApprovalSettings> | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!saved) return null;
  const approval = { ...saved, ...saving };

  const save = async (change: Partial<AgentTaskApprovalSettings>) => {
    setSaving(change);
    setMessage(null);
    setError(null);
    try {
      setSaved(await api.setAgentTaskApproval(projectId, change));
      setMessage(t('inbox.settingSaved'));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(null);
    }
  };

  return (
    <section className="settings-panel" aria-labelledby="agent-tasks-title">
      <h3 id="agent-tasks-title">{t('inbox.settings')}</h3>
      <label className="check">
        <input
          type="checkbox"
          checked={approval.requireApproval}
          disabled={saving !== null}
          onChange={(e) => void save({ requireApproval: e.target.checked })}
        />{' '}
        {t('inbox.requireApproval')}
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={approval.requireApprovalForFirstPlan}
          disabled={saving !== null}
          onChange={(e) => void save({ requireApprovalForFirstPlan: e.target.checked })}
        />{' '}
        {t('inbox.requireApprovalForFirstPlan')}
      </label>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
