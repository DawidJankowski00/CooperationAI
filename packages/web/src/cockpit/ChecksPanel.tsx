import { useEffect, useState } from 'react';
import type { ChecksState } from '../api/contract.js';
import { useApi, useLoad } from '../api/use-api.js';
import { useI18n } from '../i18n/i18n.js';

/** Runs the project's checks once in the main checkout, for modes where nobody runs them (CA-48). */
export function ChecksPanel({
  projectId,
  revision,
  onChanged,
}: {
  projectId: string;
  revision: number;
  onChanged: () => void;
}) {
  const { t } = useI18n();
  const api = useApi();
  const loaded = useLoad(`checks:${projectId}:${revision}`, () => api.getChecks(projectId));
  const [state, setState] = useState<ChecksState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (loaded.state === 'ready' && loaded.data) setState(loaded.data);
  }, [loaded]);
  if (!state) return null;

  const act = async (job: () => Promise<ChecksState>) => {
    setBusy(true);
    setError(null);
    try {
      setState(await job());
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const failed = state.results.find((r) => r.exitCode !== 0);

  return (
    <section aria-labelledby="checks-title">
      <h2 id="checks-title">{t('checks.title')}</h2>
      <p className="muted">{t('checks.intro')}</p>
      {state.status === 'running' ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => void act(() => api.stopChecks(projectId))}
        >
          {t('checks.stop')}
        </button>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => void act(() => api.startChecks(projectId))}
        >
          {t('checks.run')}
        </button>
      )}
      <p aria-live="polite" data-checks={state.status}>
        {state.status !== 'idle' && t(`checks.status.${state.status}`)}
        {state.current && <code> {state.current}</code>}
        {state.commit && (
          <span className="muted"> {t('checks.commit', { commit: state.commit })}</span>
        )}
      </p>
      {(error ?? state.message) && <p role="alert">{error ?? state.message}</p>}
      {failed && (
        <details open>
          <summary>
            <code>{failed.command}</code> {t('checks.exit', { code: failed.exitCode })}
          </summary>
          <pre className="md-code checks-output">{failed.output}</pre>
        </details>
      )}
    </section>
  );
}
