import { useEffect, useState, type FormEvent } from 'react';
import { useParams } from 'react-router';
import {
  WORK_MODES,
  WORK_MODE_LABELS,
  workModePolicy,
  type WorkMode,
} from '@cooperationai/core/browser';
import { useApi, useLoad } from '../api/use-api.js';
import { useI18n } from '../i18n/i18n.js';
import { AgentTasksPanel } from './AgentTasksPanel.js';
import { AppPanel } from './AppPanel.js';
import { AutoAgentsPanel } from './AutoAgentsPanel.js';
import { ComputerPanel } from './ComputerPanel.js';
import { RunsPanel } from './RunsPanel.js';
import { WorktreesPanel } from './WorktreesPanel.js';

/** Every setting (CA-47): of this computer, for all projects, and of the open project. */
export function SettingsPage() {
  const { t } = useI18n();
  const api = useApi();
  const { projectId = '' } = useParams();
  const about = useLoad(`settings:${projectId}`, () => api.getAbout(projectId));
  // Bumped by live events, so a change made elsewhere is read again.
  const [revision, setRevision] = useState(0);
  useEffect(
    () => api.subscribeEvents(projectId, () => setRevision((r) => r + 1)),
    [api, projectId],
  );

  if (about.state === 'loading') return <p role="status">{t('app.loading')}</p>;
  if (about.state === 'error')
    return <p role="alert">{t('app.error', { message: about.message })}</p>;
  if (!about.data) return <p role="alert">{t('app.notFound', { id: projectId })}</p>;

  return (
    <article className="settings-page">
      <h1>{t('settings.title')}</h1>
      <section aria-labelledby="settings-computer">
        <h2 id="settings-computer">{t('settings.computer')}</h2>
        <ComputerPanel revision={revision} onSaved={() => setRevision((r) => r + 1)} />
        <AppPanel revision={revision} />
      </section>
      <section key={projectId} aria-labelledby="settings-project">
        <h2 id="settings-project">{t('settings.project', { name: about.data.name })}</h2>
        <WorkModePanel projectId={projectId} initial={about.data.workMode} />
        <WorktreesPanel projectId={projectId} revision={revision} />
        <RunsPanel projectId={projectId} revision={revision} />
        <AutoAgentsPanel projectId={projectId} revision={revision} />
        <AgentTasksPanel projectId={projectId} revision={revision} />
      </section>
    </article>
  );
}

function WorkModePanel({ projectId, initial }: { projectId: string; initial: WorkMode }) {
  const { t } = useI18n();
  const api = useApi();
  const [saved, setSaved] = useState(initial);
  const [chosen, setChosen] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (workModePolicy(chosen).autoMerge && !window.confirm(t('workMode.confirmAutoMerge'))) return;
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const mode = await api.setWorkMode(projectId, chosen);
      setSaved(mode);
      setMessage(t('workMode.saved', { mode: WORK_MODE_LABELS[mode] }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="settings-panel" aria-labelledby="work-mode-title">
      <h3 id="work-mode-title">{t('workMode.title')}</h3>
      <p className="muted" id="work-mode-intro">
        {t('workMode.intro')}
      </p>
      <form onSubmit={(event) => void onSubmit(event)}>
        <div
          role="radiogroup"
          aria-labelledby="work-mode-title"
          aria-describedby="work-mode-intro"
          className="work-modes"
        >
          {WORK_MODES.map((mode) => (
            <label key={mode} className="work-mode">
              <input
                type="radio"
                name="work-mode"
                value={mode}
                checked={chosen === mode}
                disabled={busy}
                aria-describedby={`work-mode-${mode}`}
                aria-label={WORK_MODE_LABELS[mode]}
                onChange={() => {
                  setChosen(mode);
                  setMessage(null);
                }}
              />
              <span>
                <strong>{WORK_MODE_LABELS[mode]}</strong>
                {mode === 'safe' && <span className="muted"> ({t('workMode.default')})</span>}
                <span id={`work-mode-${mode}`} className="work-mode-text">
                  {t(`workMode.${mode}`)}
                </span>
              </span>
            </label>
          ))}
        </div>
        <button type="submit" disabled={busy || chosen === saved}>
          {t('workMode.save')}
        </button>
      </form>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
