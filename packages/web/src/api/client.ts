import type { AgentCard, Progress, Task, TaskState } from '@cooperationai/core';
import {
  API_BASE,
  ApiError,
  type ApiClient,
  type GraphData,
  type ProgressSnapshot,
  type ProjectAbout,
  type ProjectBoard,
  type ProjectSummary,
} from './contract.js';
import { mockApi } from './mock.js';

async function getJson<T>(path: string, fetcher: typeof fetch): Promise<T | null> {
  const response = await fetcher(`${API_BASE}${path}`, { headers: { accept: 'application/json' } });
  if (response.status === 404) return null;
  if (!response.ok)
    throw new ApiError(`${response.status} ${response.statusText}`, response.status);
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
