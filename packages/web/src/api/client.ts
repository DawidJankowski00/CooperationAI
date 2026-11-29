import {
  API_BASE,
  ApiError,
  type ApiClient,
  type ProjectAbout,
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
  };
}

/** Example data in `vite --mode mock` (development and the browser tests), the server otherwise. */
export function defaultApi(): ApiClient {
  return import.meta.env.MODE === 'mock' ? mockApi() : httpApi();
}
