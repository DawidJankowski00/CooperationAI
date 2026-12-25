import { useEffect, useState } from 'react';
import type { AutoDispatchStatus } from '../api/contract.js';
import { useApi, useLoad } from '../api/use-api.js';
import { DISPATCH_ADAPTERS } from '../dispatch/prompts.js';
import { useI18n } from '../i18n/i18n.js';

/** Which agents auto-dispatch may start (main plan §13); it is turned on and paused on Dispatch. */
export function AutoAgentsPanel({ projectId, revision }: { projectId: string; revision: number }) {
  const { t } = useI18n();
  const api = useApi();
  const loaded = useLoad(`settings-auto:${projectId}:${revision}`, () =>
    api.getAutoDispatch(projectId),
  );
  const [auto, setAuto] = useState<AutoDispatchStatus | null>(null);
  useEffect(() => {
    if (loaded.state === 'ready' && loaded.data) setAuto(loaded.data);
  }, [loaded]);
  /** The agents the owner just picked, shown while saving; dropped when saving fails. */
  const [saving, setSaving] = useState<string[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!auto) return null;

  const save = async (agents: string[]) => {
    setSaving(agents);
    setMessage(null);
    setError(null);
    try {
      setAuto(await api.setAutoDispatch(projectId, { agents }));
      setMessage(t('inbox.settingSaved'));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(null);
    }
  };

  return (
    <section className="settings-panel" aria-labelledby="auto-agents-title">
      <h3 id="auto-agents-title">{t('autoDispatch.settings')}</h3>
      <p className="muted">{t('autoDispatch.settingsIntro')}</p>
      {DISPATCH_ADAPTERS.map((adapter) => {
        const skipped = auto.skippedAgents.find((s) => s.agentId === adapter.id);
        return (
          <label key={adapter.id} className="check">
            <input
              type="checkbox"
              checked={(saving ?? auto.agents).includes(adapter.id)}
              disabled={saving !== null}
              onChange={(e) =>
                void save(
                  e.target.checked
                    ? [...auto.agents, adapter.id]
                    : auto.agents.filter((a) => a !== adapter.id),
                )
              }
            />{' '}
            {adapter.label}
            {skipped && (
              <span className="muted">
                {' — '}
                {t('autoDispatch.agentSkipped', { reason: skipped.reason })}
              </span>
            )}
          </label>
        );
      })}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
