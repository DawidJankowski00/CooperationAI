import { useEffect, useState, type FormEvent } from 'react';
import type { ComputerSettings } from '../api/contract.js';
import { useApi, useLoad } from '../api/use-api.js';
import { useI18n } from '../i18n/i18n.js';
import { gigabytes } from './size.js';

/** Settings of this computer, for every project (CA-47): the default folder for new worktrees. */
export function ComputerPanel({ revision, onSaved }: { revision: number; onSaved: () => void }) {
  const { t, language } = useI18n();
  const api = useApi();
  const loaded = useLoad(`computer:${revision}`, () => api.getComputerSettings());
  const [settings, setSettings] = useState<ComputerSettings | null>(null);
  useEffect(() => {
    if (loaded.state === 'ready' && loaded.data) setSettings(loaded.data);
  }, [loaded]);
  /** What the owner typed; null = the saved folder. */
  const [typed, setTyped] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!settings) return null;

  const save = async (dir: string | null) => {
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const next = await api.setComputerSettings({ worktreesDir: dir });
      setSettings(next);
      setTyped(null);
      setMessage(
        next.worktreesDir === null
          ? t('computer.savedNone')
          : t('computer.saved', { folder: next.worktreesDir }),
      );
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void save((typed ?? settings.worktreesDir ?? '').trim() || null);
  };

  return (
    <section className="settings-panel" aria-labelledby="computer-worktrees-title">
      <h3 id="computer-worktrees-title">{t('computer.worktrees')}</h3>
      <p className="muted">{t('computer.worktreesIntro')}</p>
      <p data-computer-folder="">
        {settings.worktreesDir === null
          ? t('computer.none')
          : t('computer.folder', { folder: settings.worktreesDir })}
        {settings.freeBytes !== null && (
          <span className="muted">
            {' '}
            ({t('worktrees.free', { size: gigabytes(settings.freeBytes, language) })})
          </span>
        )}
      </p>
      <form className="stack-form" onSubmit={onSubmit}>
        <label className="field">
          <span>{t('computer.dirLabel')}</span>
          <input
            type="text"
            spellCheck={false}
            value={typed ?? settings.worktreesDir ?? ''}
            onChange={(e) => setTyped(e.target.value)}
          />
        </label>
        <div className="dispatch-prompt-actions">
          <button type="submit" disabled={busy}>
            {t('computer.save')}
          </button>
          {settings.worktreesDir !== null && (
            <button type="button" disabled={busy} onClick={() => void save(null)}>
              {t('computer.clear')}
            </button>
          )}
        </div>
      </form>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
