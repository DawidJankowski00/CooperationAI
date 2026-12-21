import { useEffect, useState, type FormEvent } from 'react';
import type { WorktreeFailure, WorktreeInfo, WorktreesView } from '../api/contract.js';
import { useApi, useLoad } from '../api/use-api.js';
import { useI18n } from '../i18n/i18n.js';

interface WorktreesPanelProps {
  projectId: string;
  /** Bumped by the page on live events, so the list is read again. */
  revision: number;
}

/**
 * Worktrees on Dispatch (CA-45): where they go on this computer, moving the ones there are, and
 * removing single ones or all that are no longer used. The server decides what may be removed.
 */
export function WorktreesPanel({ projectId, revision }: WorktreesPanelProps) {
  const { t, language } = useI18n();
  const api = useApi();
  const loaded = useLoad(`worktrees:${projectId}:${revision}`, () => api.getWorktrees(projectId));
  const [snapshot, setSnapshot] = useState<{ projectId: string; data: WorktreesView } | null>(null);
  useEffect(() => {
    if (loaded.state === 'ready' && loaded.data) setSnapshot({ projectId, data: loaded.data });
  }, [loaded, projectId]);
  /** What the owner typed; null = the saved folder. */
  const [typed, setTyped] = useState<string | null>(null);
  const [moveExisting, setMoveExisting] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState<WorktreeFailure[]>([]);

  const view = snapshot?.projectId === projectId ? snapshot.data : null;
  if (!view) return null;
  const unused = view.worktrees.filter((w) => w.unused);

  const run = async (
    job: () => Promise<{ view: WorktreesView; failed: WorktreeFailure[]; message: string }>,
  ) => {
    setBusy(true);
    setMessage(null);
    setError(null);
    setFailed([]);
    try {
      const result = await job();
      setSnapshot({ projectId, data: result.view });
      setMessage(result.message);
      setFailed(result.failed);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const saveDir = (dir: string | null) =>
    void run(async () => {
      const result = await api.setWorktreesDir(projectId, { dir, moveExisting });
      setTyped(null);
      const text = [t('worktrees.saved', { folder: result.view.folder })];
      if (result.moved.length > 0) text.push(t('worktrees.moved', { n: result.moved.length }));
      return { ...result, message: text.join(' ') };
    });
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    saveDir((typed ?? view.dir ?? '').trim() || null);
  };
  const remove = (target: { paths: string[] } | { unused: true }, question: string) => {
    if (!window.confirm(question)) return;
    void run(async () => {
      const result = await api.removeWorktrees(projectId, target);
      return { ...result, message: t('worktrees.removed', { n: result.removed.length }) };
    });
  };

  const size = (bytes: number) =>
    `${new Intl.NumberFormat(language, { maximumFractionDigits: 1 }).format(bytes / 1024 ** 3)} GB`;
  const state = (w: WorktreeInfo) => {
    if (!w.removable) return t('worktrees.state.kept', { reason: w.reason ?? '' });
    if (w.kind === 'leftover') return t('worktrees.state.leftover');
    return w.unused ? t('worktrees.state.unused') : t('worktrees.state.free');
  };

  return (
    <section className="worktrees-panel" aria-labelledby="worktrees-title">
      <h2 id="worktrees-title">{t('worktrees.title')}</h2>
      <p className="muted">{t('worktrees.intro')}</p>
      <p data-worktrees-folder="">
        {t('worktrees.folder', { folder: view.folder })}
        {view.freeBytes !== null && (
          <span className="muted"> ({t('worktrees.free', { size: size(view.freeBytes) })})</span>
        )}
      </p>

      <form className="stack-form" onSubmit={onSubmit}>
        <label className="field">
          <span>{t('worktrees.dirLabel')}</span>
          <input
            type="text"
            spellCheck={false}
            value={typed ?? view.dir ?? ''}
            onChange={(e) => setTyped(e.target.value)}
          />
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={moveExisting}
            onChange={(e) => setMoveExisting(e.target.checked)}
          />{' '}
          {t('worktrees.moveExisting')}
        </label>
        <p className="muted">{t('worktrees.moveHint')}</p>
        <div className="dispatch-prompt-actions">
          <button type="submit" disabled={busy}>
            {t('worktrees.save')}
          </button>
          {view.dir !== null && (
            <button type="button" disabled={busy} onClick={() => saveDir(null)}>
              {t('worktrees.useDefault')}
            </button>
          )}
        </div>
      </form>

      {busy && <p role="status">{t('worktrees.working')}</p>}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      {failed.length > 0 && (
        <ul role="alert">
          {failed.map((f) => (
            <li key={f.path}>{t('worktrees.failed', { path: f.path, reason: f.reason })}</li>
          ))}
        </ul>
      )}

      {view.worktrees.length === 0 ? (
        <p>{t('worktrees.none')}</p>
      ) : (
        <>
          <div className="table-scroll">
            <table className="runs-table" aria-labelledby="worktrees-title">
              <thead>
                <tr>
                  <th scope="col">{t('worktrees.col.folder')}</th>
                  <th scope="col">{t('worktrees.col.task')}</th>
                  <th scope="col">{t('worktrees.col.state')}</th>
                  <th scope="col">{t('worktrees.col.action')}</th>
                </tr>
              </thead>
              <tbody>
                {view.worktrees.map((w) => (
                  <tr key={w.path} data-worktree={w.path}>
                    <th scope="row">
                      <code>{w.path}</code>
                    </th>
                    <td>{w.task ? `${w.task.id} ${w.task.title}` : (w.branch ?? '—')}</td>
                    <td>{state(w)}</td>
                    <td>
                      {w.removable && (
                        <button
                          type="button"
                          disabled={busy}
                          aria-label={t('worktrees.removeLabel', { path: w.path })}
                          onClick={() =>
                            remove({ paths: [w.path] }, t('worktrees.confirmOne', { path: w.path }))
                          }
                        >
                          {t('worktrees.remove')}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            type="button"
            disabled={busy || unused.length === 0}
            onClick={() =>
              remove({ unused: true }, t('worktrees.confirmAll', { n: unused.length }))
            }
          >
            {t('worktrees.removeUnused', { n: unused.length })}
          </button>
        </>
      )}
    </section>
  );
}
