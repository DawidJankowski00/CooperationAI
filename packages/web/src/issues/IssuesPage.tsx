import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import type { IssueItem, IssuesSnapshot } from '../api/contract.js';
import { useApi, useLoad } from '../api/use-api.js';
import { NotFound } from '../app/common.js';
import { useI18n } from '../i18n/i18n.js';

function safeExternalUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
  } catch {
    return null;
  }
}

export function IssuesPage() {
  const { t } = useI18n();
  const api = useApi();
  const { projectId = '' } = useParams();
  const [activeLabel, setActiveLabel] = useState<string | undefined>(undefined);
  const [labelInput, setLabelInput] = useState('');
  const [revision, setRevision] = useState(0);
  const [busyIssue, setBusyIssue] = useState<number | 'all' | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    setActiveLabel(undefined);
    setLabelInput('');
    setStatusMessage(null);
    setActionError(null);
  }, [projectId]);

  const loaded = useLoad(`issues:${projectId}:${activeLabel ?? ''}:${revision}`, () =>
    api.getIssues(projectId, activeLabel),
  );

  const [snapshot, setSnapshot] = useState<{ projectId: string; data: IssuesSnapshot } | null>(
    null,
  );
  useEffect(() => {
    if (loaded.state === 'ready' && loaded.data) {
      setSnapshot({ projectId, data: loaded.data });
      if (!labelInput) setLabelInput(loaded.data.label);
    }
  }, [loaded, projectId, labelInput]);

  const current = snapshot?.projectId === projectId ? snapshot.data : null;

  useEffect(() => {
    if (current) {
      document.title = `${t('issues.title', { name: current.projectName })} · ${t('app.name')}`;
    }
  }, [current, t]);

  if (!current) {
    if (loaded.state === 'loading') return <p role="status">{t('app.loading')}</p>;
    if (loaded.state === 'error')
      return <p role="alert">{t('app.error', { message: loaded.message })}</p>;
    return <NotFound id={projectId} />;
  }

  const unimportedCount = current.issues.filter((i) => !i.taskId).length;

  const onFilterSubmit = (event: FormEvent) => {
    event.preventDefault();
    const next = labelInput.trim();
    setStatusMessage(null);
    setActionError(null);
    setActiveLabel(next || undefined);
    setRevision((r) => r + 1);
  };

  const onImport = async (issueNumber?: number) => {
    setBusyIssue(issueNumber ?? 'all');
    setStatusMessage(null);
    setActionError(null);
    try {
      const res = await api.importIssues(projectId, {
        label: current.label,
        ...(issueNumber !== undefined ? { issueNumber } : {}),
      });
      setStatusMessage(
        t('issues.importResult', {
          imported: String(res.importedCount),
          skipped: String(res.skippedCount),
        }),
      );
      setRevision((r) => r + 1);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusyIssue(null);
    }
  };

  return (
    <article className="issues">
      <header className="issues-header">
        <div>
          <h1>{t('issues.heading')}</h1>
          <p className="muted">
            {current.autoImportMinutes > 0
              ? t('issues.autoImportOn', { minutes: String(current.autoImportMinutes) })
              : t('issues.autoImportOff')}
          </p>
        </div>
        <div className="issues-actions">
          <form className="issues-filter" onSubmit={onFilterSubmit}>
            <label className="field">
              <span>{t('issues.labelFilter')}</span>
              <input
                type="text"
                value={labelInput}
                onChange={(e) => setLabelInput(e.target.value)}
              />
            </label>
            <button type="submit">{t('issues.applyLabel')}</button>
          </form>
          <button
            type="button"
            onClick={() => setRevision((r) => r + 1)}
            disabled={busyIssue !== null}
          >
            {t('issues.refresh')}
          </button>
          <button
            type="button"
            className="primary"
            disabled={unimportedCount === 0 || busyIssue !== null || Boolean(current.error)}
            onClick={() => void onImport()}
          >
            {busyIssue === 'all'
              ? t('issues.importing')
              : t('issues.importAll', { count: String(unimportedCount) })}
          </button>
        </div>
      </header>

      <p className="muted">{t('issues.untrustedNote')}</p>

      {statusMessage && (
        <p className="issues-status" role="status" aria-live="polite">
          {statusMessage}
        </p>
      )}
      {actionError && (
        <p className="issues-error" role="alert">
          {actionError}
        </p>
      )}
      {current.error && (
        <p className="issues-error" role="alert">
          {t('issues.ghError', { reason: current.error })}
        </p>
      )}

      {!current.error && current.issues.length === 0 ? (
        <p className="muted">{t('issues.empty', { label: current.label })}</p>
      ) : (
        <ul className="issue-list">
          {current.issues.map((issue) => (
            <IssueRow
              key={issue.number}
              projectId={projectId}
              issue={issue}
              busy={busyIssue !== null}
              importingThis={busyIssue === issue.number}
              onImport={() => void onImport(issue.number)}
            />
          ))}
        </ul>
      )}
    </article>
  );
}

function IssueRow({
  projectId,
  issue,
  busy,
  importingThis,
  onImport,
}: {
  projectId: string;
  issue: IssueItem;
  busy: boolean;
  importingThis: boolean;
  onImport: () => void;
}) {
  const { t } = useI18n();
  const safeUrl = safeExternalUrl(issue.url);
  const preview = issue.body.trim().slice(0, 220);

  return (
    <li className="issue-card">
      <div className="issue-card-main">
        <div className="issue-card-title">
          <code>{`#${issue.number}`}</code>
          <strong>{issue.title}</strong>
          {safeUrl && (
            <a href={safeUrl} target="_blank" rel="noreferrer" className="issue-ext-link">
              {t('issues.openOnGitHub', { number: String(issue.number) })}
            </a>
          )}
        </div>
        {preview && <p className="issue-body muted">{preview}</p>}
        <div className="issue-meta">
          {issue.labels.map((label) => (
            <span key={label} className="chip">
              {label}
            </span>
          ))}
          {issue.author && (
            <span className="muted">{t('issues.byAuthor', { author: issue.author })}</span>
          )}
        </div>
      </div>
      <div className="issue-card-action">
        {issue.taskId ? (
          <div className="issue-linked">
            <span className="chip status-ready">
              {t('issues.imported', { taskId: issue.taskId })}
            </span>
            <Link to={`/p/${encodeURIComponent(projectId)}/progress`}>{t('issues.viewTask')}</Link>
          </div>
        ) : (
          <button type="button" disabled={busy} onClick={onImport}>
            {importingThis ? t('issues.importing') : t('issues.importOne')}
          </button>
        )}
      </div>
    </li>
  );
}
