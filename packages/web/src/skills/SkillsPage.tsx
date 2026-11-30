import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import type { SkillsSnapshot, SkillUpdateCheck } from '../api/contract.js';
import { useApi, useLoad } from '../api/use-api.js';
import { NotFound } from '../app/common.js';
import { useI18n } from '../i18n/i18n.js';

/**
 * Skills (main plan §10): installed skills with their source and pinned commit (update with a
 * diff, remove), and proposals from sources that are not trusted — shown with their source,
 * preview and files, installed only on a click.
 */
export function SkillsPage() {
  const { t } = useI18n();
  const api = useApi();
  const { projectId = '' } = useParams();
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [update, setUpdate] = useState<SkillUpdateCheck | null>(null);

  useEffect(() => {
    if (!projectId) return;
    return api.subscribeEvents(projectId, () => setRevision((r) => r + 1));
  }, [api, projectId]);

  const loaded = useLoad(`skills:${projectId}:${revision}`, () => api.getSkills(projectId));
  const [snapshot, setSnapshot] = useState<{ projectId: string; data: SkillsSnapshot } | null>(
    null,
  );
  useEffect(() => {
    if (loaded.state === 'ready' && loaded.data) setSnapshot({ projectId, data: loaded.data });
  }, [loaded, projectId]);
  const current = snapshot?.projectId === projectId ? snapshot.data : null;

  useEffect(() => {
    document.title = `${t('skills.title')} · ${t('app.name')}`;
  }, [t]);

  if (!current) {
    if (loaded.state === 'loading') return <p role="status">{t('app.loading')}</p>;
    if (loaded.state === 'error')
      return <p role="alert">{t('app.error', { message: loaded.message })}</p>;
    return <NotFound id={projectId} />;
  }

  const run = async (key: string, action: () => Promise<string>) => {
    setBusy(key);
    setError(null);
    setMessage(null);
    try {
      setMessage(await action());
      setRevision((r) => r + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const short = (commit: string | null) => (commit ? commit.slice(0, 7) : '');

  return (
    <article className="skills-page">
      <header className="dispatch-header">
        <div>
          <h1>{t('skills.title')}</h1>
          <p className="muted">
            {t('skills.trusted', { sources: current.trustedSources.join(', ') || '—' })}
          </p>
        </div>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() =>
            void run('search', async () => {
              const result = await api.searchSkills(projectId);
              return (
                t('skills.searched', {
                  terms: result.terms.join(', ') || '—',
                  installed: result.installed.map((s) => s.name).join(', ') || '—',
                  proposed: result.proposed.map((s) => s.name).join(', ') || '—',
                }) +
                (result.errors.length
                  ? ` ${t('skills.searchErrors', { errors: result.errors.join('; ') })}`
                  : '')
              );
            })
          }
        >
          {busy === 'search' ? t('skills.searching') : t('skills.search')}
        </button>
      </header>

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

      <section aria-labelledby="skills-proposals" className="inbox-panel">
        <h2 id="skills-proposals">{t('skills.proposals', { count: current.proposals.length })}</h2>
        {current.proposals.length === 0 ? (
          <p className="muted">{t('skills.noProposals')}</p>
        ) : (
          <ul className="skill-list">
            {current.proposals.map((p) => (
              <li key={`${p.source}/${p.name}`} data-skill={p.name} className="skill-card">
                <h3>
                  <code>{p.name}</code>
                  {' · '}
                  {t('skills.from', { source: p.source, commit: short(p.commit) })}
                </h3>
                <p className="muted">
                  {t('skills.foundFor', { reason: p.reason, installs: p.installs })}
                </p>
                {p.hasScripts && (
                  <p className="dispatch-warn-error" role="note">
                    {t('skills.hasScripts')}
                  </p>
                )}
                <p className="muted">{t('skills.untrusted')}</p>
                <pre className="dispatch-prompt" aria-label={t('skills.preview', { name: p.name })}>
                  {p.preview}
                </pre>
                <p>{t('skills.files', { files: p.files.join(', ') })}</p>
                <div className="inbox-actions">
                  <button
                    type="button"
                    disabled={busy !== null}
                    aria-label={t('skills.installOne', { name: p.name })}
                    onClick={() =>
                      void run(`install:${p.name}`, async () => {
                        await api.installSkill(projectId, p.source, p.name);
                        return t('skills.installed', { name: p.name });
                      })
                    }
                  >
                    {t('skills.install')}
                  </button>
                  <button
                    type="button"
                    disabled={busy !== null}
                    aria-label={t('skills.dismissOne', { name: p.name })}
                    onClick={() =>
                      void run(`dismiss:${p.name}`, async () => {
                        await api.dismissSkill(projectId, p.source, p.name);
                        return t('skills.dismissed', { name: p.name });
                      })
                    }
                  >
                    {t('skills.dismiss')}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="skills-installed" className="inbox-panel">
        <h2 id="skills-installed">
          {t('skills.installedHeading', { count: current.installed.length })}
        </h2>
        {current.installed.length === 0 ? (
          <p className="muted">{t('skills.noneInstalled')}</p>
        ) : (
          <ul className="inbox-list">
            {current.installed.map((s) => (
              <li key={s.name} data-skill={s.name}>
                <div>
                  <code>{s.name}</code>
                  <span className="muted">
                    {' · '}
                    {s.own
                      ? t('skills.own')
                      : t('skills.from', { source: s.source, commit: short(s.commit) })}
                    {s.hasScripts ? ` · ${t('skills.scriptsBadge')}` : ''}
                  </span>
                </div>
                {!s.own && (
                  <div className="inbox-actions">
                    <button
                      type="button"
                      disabled={busy !== null}
                      aria-label={t('skills.checkUpdateOne', { name: s.name })}
                      onClick={() =>
                        void run(`check:${s.name}`, async () => {
                          const check = await api.checkSkillUpdate(projectId, s.name);
                          setUpdate(check.upToDate ? null : check);
                          return check.upToDate
                            ? t('skills.upToDate', { name: s.name })
                            : t('skills.updateAvailable', { name: s.name, to: short(check.to) });
                        })
                      }
                    >
                      {t('skills.checkUpdate')}
                    </button>
                    <button
                      type="button"
                      disabled={busy !== null}
                      aria-label={t('skills.removeOne', { name: s.name })}
                      onClick={() =>
                        void run(`remove:${s.name}`, async () => {
                          await api.removeSkill(projectId, s.name);
                          if (update?.name === s.name) setUpdate(null);
                          return t('skills.removed', { name: s.name });
                        })
                      }
                    >
                      {t('skills.remove')}
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {update && (
          <div
            className="skill-update"
            role="region"
            aria-label={t('skills.updateDiff', { name: update.name })}
          >
            <h3>
              {t('skills.updateHeading', {
                name: update.name,
                from: short(update.from),
                to: short(update.to),
              })}
            </h3>
            <pre className="dispatch-prompt">{update.diff.join('\n')}</pre>
            <div className="inbox-actions">
              <button
                type="button"
                disabled={busy !== null}
                onClick={() =>
                  void run(`update:${update.name}`, async () => {
                    await api.updateSkill(projectId, update.name);
                    const name = update.name;
                    setUpdate(null);
                    return t('skills.updated', { name });
                  })
                }
              >
                {t('skills.applyUpdate')}
              </button>
              <button type="button" disabled={busy !== null} onClick={() => setUpdate(null)}>
                {t('task.form.cancel')}
              </button>
            </div>
          </div>
        )}
      </section>
    </article>
  );
}
