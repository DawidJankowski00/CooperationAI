import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useParams } from 'react-router';
import { useApi, useLoad } from '../api/use-api.js';
import { LANGUAGES, useI18n, type Language } from '../i18n/i18n.js';
import { rememberProject } from './last-project.js';
import { THEME_CHOICES, useTheme, type ThemeChoice } from './theme.js';

export const MAIN_ID = 'main';

/** The frame of every view: skip link, header with the project switcher and settings, the view. */
export function Layout() {
  const { t } = useI18n();
  const { projectId = '' } = useParams();
  useEffect(() => rememberProject(projectId), [projectId]);

  return (
    <div className="app">
      <a className="skip-link" href={`#${MAIN_ID}`}>
        {t('app.skipToContent')}
      </a>
      <header className="app-header">
        <span className="brand">{t('app.name')}</span>
        <ProjectSwitcher current={projectId} />
        <nav aria-label={t('app.mainNav')}>
          <ul className="nav-list">
            <li>
              <NavLink end to={`/p/${encodeURIComponent(projectId)}`}>
                {t('nav.cockpit')}
              </NavLink>
            </li>
            <li>
              <NavLink to={`/p/${encodeURIComponent(projectId)}/about`}>{t('nav.about')}</NavLink>
            </li>
            <li>
              <NavLink to={`/p/${encodeURIComponent(projectId)}/progress`}>
                {t('nav.progress')}
              </NavLink>
            </li>
            <li>
              <NavLink to={`/p/${encodeURIComponent(projectId)}/graph`}>{t('nav.graph')}</NavLink>
            </li>
            <li>
              <NavLink to={`/p/${encodeURIComponent(projectId)}/dispatch`}>
                {t('nav.dispatch')}
              </NavLink>
            </li>
            <li>
              <NavLink to={`/p/${encodeURIComponent(projectId)}/issues`}>{t('nav.issues')}</NavLink>
            </li>
            <li>
              <NavLink to={`/p/${encodeURIComponent(projectId)}/skills`}>{t('nav.skills')}</NavLink>
            </li>
            <li>
              <NavLink to={`/p/${encodeURIComponent(projectId)}/runs`}>
                {t('nav.runHistory')}
              </NavLink>
            </li>
            <li>
              <NavLink to={`/p/${encodeURIComponent(projectId)}/settings`}>
                {t('nav.settings')}
              </NavLink>
            </li>
          </ul>
        </nav>
        <UpdateNotice projectId={projectId} />
        <Settings />
      </header>
      <main id={MAIN_ID} tabIndex={-1} className="app-main">
        <Outlet />
      </main>
    </div>
  );
}

/** A link to Settings when npm has a newer version (CA-49); the server asks at most once a day. */
function UpdateNotice({ projectId }: { projectId: string }) {
  const { t } = useI18n();
  const api = useApi();
  const { pathname } = useLocation();
  const loaded = useLoad(`update-notice:${pathname}`, () => api.getAppInfo());
  const [latest, setLatest] = useState<string | null>(null);
  useEffect(() => {
    if (loaded.state === 'ready')
      setLatest(loaded.data?.updates.newer ? loaded.data.updates.latest : null);
  }, [loaded]);
  if (!latest) return null;
  return (
    <Link className="update-notice" to={`/p/${encodeURIComponent(projectId)}/settings`}>
      {t('appInfo.notice', { version: latest })}
    </Link>
  );
}

function ProjectSwitcher({ current }: { current: string }) {
  const { t } = useI18n();
  const api = useApi();
  const navigate = useNavigate();
  const projects = useLoad('projects', () => api.listProjects());
  const list = projects.state === 'ready' ? projects.data : [];
  const known = list.some((p) => p.id === current);

  return (
    <label className="field">
      <span>{t('switcher.label')}</span>
      <select
        value={known ? current : ''}
        disabled={list.length === 0}
        onChange={(event) => void navigate(`/p/${encodeURIComponent(event.target.value)}`)}
      >
        {!known && <option value="" disabled />}
        {list.map((project) => (
          <option key={project.id} value={project.id}>
            {project.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function Settings() {
  const { t, language, setLanguage } = useI18n();
  const theme = useTheme();
  return (
    <div className="settings" role="group" aria-label={t('app.settings')}>
      <label className="field">
        <span>{t('language.label')}</span>
        <select value={language} onChange={(event) => setLanguage(event.target.value as Language)}>
          {LANGUAGES.map((code) => (
            <option key={code} value={code} lang={code}>
              {t(`language.${code}`)}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>{t('theme.label')}</span>
        <select
          value={theme.choice}
          onChange={(event) => theme.setChoice(event.target.value as ThemeChoice)}
        >
          {THEME_CHOICES.map((choice) => (
            <option key={choice} value={choice}>
              {t(`theme.${choice}`)}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
