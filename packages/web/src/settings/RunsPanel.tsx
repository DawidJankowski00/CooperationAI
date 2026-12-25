import { useEffect, useState, type FormEvent } from 'react';
import type { RunsConfig } from '../api/contract.js';
import { useApi, useLoad } from '../api/use-api.js';
import { DISPATCH_ADAPTERS } from '../dispatch/prompts.js';
import { useI18n } from '../i18n/i18n.js';

/** Runs started from the page: how many at once, and permission flags per agent. */
export function RunsPanel({ projectId, revision }: { projectId: string; revision: number }) {
  const { t } = useI18n();
  const api = useApi();
  const loaded = useLoad(`settings-runs:${projectId}:${revision}`, () => api.getRuns(projectId));
  const [config, setConfig] = useState<RunsConfig | null>(null);
  useEffect(() => {
    if (loaded.state === 'ready' && loaded.data) setConfig(loaded.data.config);
  }, [loaded]);
  // What the owner typed, kept over live reloads until it is saved.
  const [maxTyped, setMaxTyped] = useState<string | null>(null);
  const [flagsTyped, setFlagsTyped] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!config) return null;
  const maxValue = maxTyped ?? String(config.maxParallel);
  const flagsValue = (id: string) => flagsTyped[id] ?? (config.permissionFlags[id] ?? []).join(' ');

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    setError(null);
    const maxParallel = Number.parseInt(maxValue, 10);
    const permissionFlags: Record<string, string[]> = {};
    for (const { id } of DISPATCH_ADAPTERS) {
      const flags = flagsValue(id).split(/\s+/).filter(Boolean);
      if (flags.length > 0) permissionFlags[id] = flags;
    }
    try {
      const next = await api.setRunsConfig(projectId, {
        ...(Number.isInteger(maxParallel) ? { maxParallel } : {}),
        permissionFlags,
      });
      setConfig(next);
      setMaxTyped(null);
      setFlagsTyped({});
      setMessage(t('runs.settingsSaved'));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="settings-panel" aria-labelledby="runs-settings-title">
      <h3 id="runs-settings-title">{t('runs.settingsHeading')}</h3>
      <form className="stack-form" onSubmit={(e) => void onSubmit(e)}>
        <label className="field">
          <span>{t('runs.maxParallel')}</span>
          <input
            type="number"
            min={1}
            max={16}
            value={maxValue}
            onChange={(e) => setMaxTyped(e.target.value)}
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
                spellCheck={false}
                value={flagsValue(adapter.id)}
                onChange={(e) =>
                  setFlagsTyped((prev) => ({ ...prev, [adapter.id]: e.target.value }))
                }
              />
            </label>
          ))}
        </fieldset>
        <button type="submit" disabled={busy}>
          {t('runs.saveSettings')}
        </button>
      </form>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
