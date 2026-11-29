import type { AgentCard, Progress, Task, TaskState } from '@cooperationai/core';
import {
  API_BASE,
  ApiError,
  type ApiClient,
  type GraphData,
  type ImportIssuesResponse,
  type IssueItem,
  type IssuesSnapshot,
  type ProgressSnapshot,
  type ProjectAbout,
  type ProjectBoard,
  type ProjectSummary,
} from './contract.js';
import { mockApi } from './mock.js';

function readServerToken(): string | null {
  if (typeof document === 'undefined') return null;
  const content = document.querySelector('meta[name="coop-token"]')?.getAttribute('content');
  return content?.trim() || null;
}

async function getJson<T>(path: string, fetcher: typeof fetch): Promise<T | null> {
  const response = await fetcher(`${API_BASE}${path}`, { headers: { accept: 'application/json' } });
  if (response.status === 404) return null;
  if (!response.ok)
    throw new ApiError(`${response.status} ${response.statusText}`, response.status);
  return (await response.json()) as T;
}

async function postJson<T>(path: string, body: unknown, fetcher: typeof fetch): Promise<T> {
  const token = readServerToken();
  const headers: Record<string, string> = {
    accept: 'application/json',
    'content-type': 'application/json',
  };
  if (token) headers['x-coop-token'] = token;
  const response = await fetcher(`${API_BASE}${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    let detail = `${response.status} ${response.statusText}`;
    try {
      const json = (await response.json()) as { error?: string };
      if (json.error) detail = json.error;
    } catch {
      // Keep status text when body is not JSON.
    }
    throw new ApiError(detail, response.status);
  }
  return (await response.json()) as T;
}

/** The client of the local server's API (same origin). */
export function httpApi(fetcher: typeof fetch = fetch.bind(globalThis)): ApiClient {
  return {
    async listProjects() {
      return (await getJson<ProjectSummary[]>('/projects', fetcher)) ?? [];
    },
    getAbout(projectId) {
      return getJson<ProjectAbout>(`/projects/${encodeURIComponent(projectId)}/about`, fetcher);
    },
    async getProgressSnapshot(projectId): Promise<ProgressSnapshot | null> {
      const encoded = encodeURIComponent(projectId);
      const [about, board, progress, agentsRes, tasksRes] = await Promise.all([
        getJson<ProjectAbout>(`/projects/${encoded}/about`, fetcher),
        getJson<ProjectBoard>(`/projects/${encoded}/board`, fetcher),
        getJson<Progress & { notes?: string }>(`/projects/${encoded}/progress`, fetcher),
        getJson<{ agents: AgentCard[] }>(`/projects/${encoded}/agents`, fetcher),
        getJson<{ tasks: Task[] }>(`/projects/${encoded}/tasks`, fetcher),
      ]);
      if (!about || !board || !progress || !agentsRes) return null;
      const metaById = new Map((tasksRes?.tasks ?? []).map((t) => [t.id, t]));
      const enrichedTasks = board.tasks.map((t) => {
        const meta = metaById.get(t.id);
        return {
          ...t,
          ...(meta?.origin ? { origin: meta.origin } : {}),
          ...(meta ? { blocked_reason: meta.blocked_reason } : {}),
        };
      });
      return {
        projectName: about.name,
        board: { ...board, tasks: enrichedTasks },
        progress,
        agents: agentsRes.agents,
        notes: progress.notes ?? '',
      };
    },
    async getGraph(projectId): Promise<GraphData | null> {
      const encoded = encodeURIComponent(projectId);
      const [about, tasksRes, board] = await Promise.all([
        getJson<ProjectAbout>(`/projects/${encoded}/about`, fetcher),
        getJson<{ tasks: (Task & { state: TaskState })[] }>(`/projects/${encoded}/tasks`, fetcher),
        getJson<ProjectBoard>(`/projects/${encoded}/board`, fetcher),
      ]);
      if (!about || !tasksRes || !board) return null;
      return {
        projectName: about.name,
        tasks: tasksRes.tasks.map((t) => ({
          id: t.id,
          title: t.title,
          kind: t.kind,
          parent: t.parent,
          state: t.state,
          dependsOn: t.depends_on,
          estimate: t.estimate,
          author: t.author,
          reviewer: t.reviewer,
          area: t.area,
        })),
        criticalPath: board.criticalPath.ids,
      };
    },
    async getIssues(projectId, label): Promise<IssuesSnapshot | null> {
      const encoded = encodeURIComponent(projectId);
      const query = label?.trim() ? `?label=${encodeURIComponent(label.trim())}` : '';
      const [about, res] = await Promise.all([
        getJson<ProjectAbout>(`/projects/${encoded}/about`, fetcher),
        getJson<{
          label: string;
          autoImportMinutes: number;
          issues: IssueItem[];
          error?: string;
          errorKind?: 'invalid_label' | 'not_installed' | 'failed';
        }>(`/projects/${encoded}/issues${query}`, fetcher),
      ]);
      if (!about || !res) return null;
      return {
        projectName: about.name,
        label: res.label,
        autoImportMinutes: res.autoImportMinutes,
        issues: res.issues,
        ...(res.error ? { error: res.error } : {}),
        ...(res.errorKind ? { errorKind: res.errorKind } : {}),
      };
    },
    importIssues(projectId, options = {}): Promise<ImportIssuesResponse> {
      const encoded = encodeURIComponent(projectId);
      return postJson<ImportIssuesResponse>(`/projects/${encoded}/issues/import`, options, fetcher);
    },
    subscribeEvents(projectId, onEvent, onStatus) {
      if (typeof EventSource === 'undefined') return () => undefined;
      const source = new EventSource(
        `${API_BASE}/projects/${encodeURIComponent(projectId)}/events`,
      );
      const handle = () => onEvent();
      const onOpen = () => onStatus?.('live');
      const onError = () => onStatus?.('reconnecting');
      source.addEventListener('task_changed', handle);
      source.addEventListener('agent_changed', handle);
      source.addEventListener('config_changed', handle);
      source.addEventListener('open', onOpen);
      source.addEventListener('error', onError);
      return () => {
        source.removeEventListener('task_changed', handle);
        source.removeEventListener('agent_changed', handle);
        source.removeEventListener('config_changed', handle);
        source.removeEventListener('open', onOpen);
        source.removeEventListener('error', onError);
        source.close();
      };
    },
  };
}

/** Example data in `vite --mode mock` (development and the browser tests), the server otherwise. */
export function defaultApi(): ApiClient {
  return import.meta.env.MODE === 'mock' ? mockApi() : httpApi();
}
