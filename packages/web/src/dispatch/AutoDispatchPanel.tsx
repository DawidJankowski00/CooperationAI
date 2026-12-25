import { useEffect, useState } from 'react';
import type { AutoDispatchStatus } from '../api/contract.js';
import { useApi, useLoad } from '../api/use-api.js';
import { useI18n } from '../i18n/i18n.js';
import { DISPATCH_ADAPTERS } from './prompts.js';

interface AutoDispatchPanelProps {
  projectId: string;
  /** Bumped by the page on live events, so the state is read again. */
  revision: number;
}

/**
 * Auto-dispatch on Dispatch (main plan §13, CA-31): off by default; the owner picks the agents it
 * may start, turns it on, pauses it, and sees what waits and why. It never merges.
 */
export function AutoDispatchPanel({ projectId, revision }: AutoDispatchPanelProps) {
  const { t } = useI18n();
  const api = useApi();
  const [own, setOwn] = useState(0);
  const loaded = useLoad(`auto-dispatch:${projectId}:${revision}:${own}`, () =>
    api.getAutoDispatch(projectId),
  );
  const [snapshot, setSnapshot] = useState<{ projectId: string; data: AutoDispatchStatus } | null>(
    null,
  );
  useEffect(() => {
    if (loaded.state === 'ready' && loaded.data) setSnapshot({ projectId, data: loaded.data });
  }, [loaded, projectId]);
  const [busy, setBusy] = useState(false);
  /** The agents the owner just picked, shown while saving; dropped when saving fails. */
  const [savingAgents, setSavingAgents] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const auto = snapshot?.projectId === projectId ? snapshot.data : null;
  if (!auto) return null;

  const save = async (change: { enabled?: boolean; agents?: string[] }) => {
    setBusy(true);
    setError(null);
    setSavingAgents(change.agents ?? null);
    try {
      const next = await api.setAutoDispatch(projectId, change);
      setSnapshot({ projectId, data: next });
      setOwn((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSavingAgents(null);
      setBusy(false);
    }
  };
  const toggleAgent = (agentId: string, on: boolean) =>
    void save({
      agents: on ? [...auto.agents, agentId] : auto.agents.filter((a) => a !== agentId),
    });
  const tick = auto.lastTick;

  return (
    <section className="auto-dispatch" aria-labelledby="auto-dispatch-title">
      <h2 id="auto-dispatch-title">{t('autoDispatch.title')}</h2>
      <p className="muted">{t('autoDispatch.intro')}</p>
      <p data-auto-dispatch-state={auto.enabled ? 'on' : 'off'}>
        <strong>{auto.enabled ? t('autoDispatch.on') : t('autoDispatch.off')}</strong>
      </p>

      <fieldset className="runs-flags-fieldset">
        <legend>{t('autoDispatch.agents')}</legend>
        {DISPATCH_ADAPTERS.map((adapter) => {
          const skipped = auto.skippedAgents.find((s) => s.agentId === adapter.id);
          return (
            <label key={adapter.id} className="check">
              <input
                type="checkbox"
                checked={(savingAgents ?? auto.agents).includes(adapter.id)}
                disabled={busy}
                onChange={(e) => toggleAgent(adapter.id, e.target.checked)}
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
      </fieldset>

      <button
        type="button"
        disabled={busy || (!auto.enabled && auto.agents.length === 0)}
        onClick={() => void save({ enabled: !auto.enabled })}
      >
        {auto.enabled ? t('autoDispatch.pause') : t('autoDispatch.turnOn')}
      </button>
      {!auto.enabled && auto.agents.length === 0 && (
        <p className="muted">{t('autoDispatch.pickAgents')}</p>
      )}
      {error && <p role="alert">{error}</p>}

      {auto.enabled && tick && (
        <div className="auto-dispatch-tick">
          {tick.started.length > 0 && (
            <>
              <h3>{t('autoDispatch.started')}</h3>
              <ul>
                {tick.started.map((s) => (
                  <li key={`${s.taskId}:${s.role}`}>
                    {t('autoDispatch.startedItem', {
                      taskId: s.taskId,
                      agent: s.agentId,
                      role: t(`dispatch.role.${s.role}`),
                    })}
                  </li>
                ))}
              </ul>
            </>
          )}
          {tick.waiting.length + tick.errors.length > 0 && (
            <>
              <h3>{t('autoDispatch.waiting')}</h3>
              <ul data-auto-dispatch-waiting="">
                {[...tick.errors, ...tick.waiting].map((w) => (
                  <li key={`${w.taskId}:${w.reason}`}>
                    <code>{w.taskId}</code> — {w.reason}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </section>
  );
}
