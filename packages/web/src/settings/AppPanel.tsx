import { useEffect, useState } from 'react';
import type { AppInfo } from '../api/contract.js';
import { useApi, useLoad } from '../api/use-api.js';
import { useI18n } from '../i18n/i18n.js';

const UPDATE_COMMAND = 'npm install -g cooperationai@latest';
const connectCommand = (path: string) => `coop connect "${path}"`;

/** The program itself (CA-49): its version, a newer one, projects to connect again, stopping it. */
export function AppPanel({ revision }: { revision: number }) {
  const { t, language } = useI18n();
  const api = useApi();
  const loaded = useLoad(`app-info:${revision}`, () => api.getAppInfo());
  const [info, setInfo] = useState<AppInfo | null>(null);
  useEffect(() => {
    if (loaded.state === 'ready' && loaded.data) setInfo(loaded.data);
  }, [loaded]);
  /** What the owner just chose, shown while it is being saved. */
  const [saving, setSaving] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!info) return null;
  const { updates, outdatedProjects } = info;

  const setChecking = async (enabled: boolean) => {
    setSaving(enabled);
    setError(null);
    try {
      setInfo(await api.setUpdateCheck(enabled));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(null);
    }
  };
  const stop = async () => {
    const question =
      info.activeRuns > 0
        ? t('appInfo.confirmStopRuns', { n: info.activeRuns })
        : t('appInfo.confirmStop');
    if (!window.confirm(question)) return;
    setBusy(true);
    setError(null);
    try {
      await api.stopApp(info.activeRuns > 0);
      setStopped(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="settings-panel" aria-labelledby="app-info-title">
      <h3 id="app-info-title">{t('appInfo.title')}</h3>
      <p data-app-version="">
        {info.version
          ? t('appInfo.version', { version: info.version })
          : t('appInfo.versionUnknown')}{' '}
        {updates.newer && updates.latest ? (
          <strong>{t('appInfo.newer', { version: updates.latest })}</strong>
        ) : (
          updates.enabled && updates.latest && <span className="muted">{t('appInfo.newest')}</span>
        )}
        {updates.enabled && updates.checkedAt && (
          <span className="muted">
            {' '}
            {t('appInfo.checkedAt', {
              date: new Date(updates.checkedAt).toLocaleString(language),
            })}
          </span>
        )}
      </p>
      <label className="check">
        <input
          type="checkbox"
          checked={saving ?? updates.enabled}
          disabled={saving !== null}
          aria-describedby="app-info-check-hint"
          onChange={(e) => void setChecking(e.target.checked)}
        />{' '}
        {t('appInfo.check')}
      </label>
      <p className="muted" id="app-info-check-hint">
        {t('appInfo.checkHint')}
      </p>

      {updates.newer && (
        <>
          <h4>{t('appInfo.howTo')}</h4>
          <ol>
            <li>{t('appInfo.stepStop')}</li>
            <li>
              {t('appInfo.stepInstall')} <code>{UPDATE_COMMAND}</code>
            </li>
            <li>{t('appInfo.stepStart')}</li>
          </ol>
        </>
      )}
      {outdatedProjects.length > 0 && (
        <>
          <h4>{t('appInfo.outdated')}</h4>
          <p className="muted">{t('appInfo.outdatedHint')}</p>
          <ul data-outdated-projects="">
            {outdatedProjects.map((p) => (
              <li key={p.id}>
                {p.name}: <code>{connectCommand(p.path)}</code>
              </li>
            ))}
          </ul>
        </>
      )}

      {info.canStop && !stopped && (
        <button type="button" disabled={busy} onClick={() => void stop()}>
          {t('appInfo.stop')}
        </button>
      )}
      {stopped && <p role="status">{t('appInfo.stopped')}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
