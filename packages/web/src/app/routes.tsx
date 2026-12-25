import { Navigate, createBrowserRouter, useLocation, useParams } from 'react-router';
import { AboutPage } from '../about/AboutPage.js';
import { useApi, useLoad } from '../api/use-api.js';
import { CockpitPage } from '../cockpit/CockpitPage.js';
import { useI18n } from '../i18n/i18n.js';
import { DispatchPage } from '../dispatch/DispatchPage.js';
import { GraphPage } from '../graph/GraphPage.js';
import { IssuesPage } from '../issues/IssuesPage.js';
import { SkillsPage } from '../skills/SkillsPage.js';
import { ProgressPage } from '../progress/ProgressPage.js';
import { RunsPage } from '../runs/RunsPage.js';
import { SettingsPage } from '../settings/SettingsPage.js';
import { TaskPage } from '../task/TaskPage.js';
import { CONNECT_COMMAND } from './common.js';
import { projectToOpen } from './last-project.js';
import { Layout } from './Layout.js';

/** `/` opens the project opened last (or the first one); every view lives under `/p/:projectId/`. */
export function createRouter() {
  return createBrowserRouter([
    { path: '/', element: <FirstProject /> },
    {
      path: '/p/:projectId',
      element: <Layout />,
      children: [
        { index: true, element: <FirstView /> },
        { path: 'about', element: <AboutPage /> },
        { path: 'progress', element: <ProgressPage /> },
        { path: 'graph', element: <GraphPage /> },
        { path: 'dispatch', element: <DispatchPage /> },
        { path: 'tasks/:taskId', element: <TaskPage /> },
        { path: 'issues', element: <IssuesPage /> },
        { path: 'skills', element: <SkillsPage /> },
        { path: 'runs', element: <RunsPage /> },
        { path: 'settings', element: <SettingsPage /> },
        { path: '*', element: <UnknownView /> },
      ],
    },
    { path: '*', element: <Navigate to="/" replace /> },
  ]);
}

function FirstProject() {
  const { t } = useI18n();
  const api = useApi();
  const projects = useLoad('projects', () => api.listProjects());
  if (projects.state === 'loading') return <p role="status">{t('app.loading')}</p>;
  if (projects.state === 'error')
    return <p role="alert">{t('app.error', { message: projects.message })}</p>;
  const first = projectToOpen(projects.data);
  if (!first) return <p>{t('app.noProjects', { command: CONNECT_COMMAND })}</p>;
  return <Navigate to={`/p/${encodeURIComponent(first.id)}`} replace />;
}

/** The cockpit. `/p/<id>/` becomes `/p/<id>`, or its link in the menu would not show as current. */
function FirstView() {
  const { pathname } = useLocation();
  return pathname.endsWith('/') ? (
    <Navigate to={pathname.replace(/\/+$/, '')} replace />
  ) : (
    <CockpitPage />
  );
}

/** A view that does not exist (yet): back to the project's first page. */
function UnknownView() {
  const { projectId = '' } = useParams();
  return <Navigate to={`/p/${encodeURIComponent(projectId)}`} replace />;
}
