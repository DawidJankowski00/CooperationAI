import type { AgentCard } from '@cooperationai/core';

/**
 * What the page reads from the local server. The server (CA-05) implements these routes with
 * the same types; agent fields come from the core's `AgentCard`, so both sides share them.
 *
 *   GET /api/v1/projects            → ProjectSummary[]
 *   GET /api/v1/projects/:id/about  → ProjectAbout
 */
export const API_BASE = '/api/v1';

export interface ProjectSummary {
  id: string;
  name: string;
}

export interface AboutAgent extends Pick<AgentCard, 'agentId' | 'tool' | 'family' | 'model'> {
  /** How the agent works with the project. */
  connection: 'mcp' | 'files';
}

export interface ProjectAbout extends ProjectSummary {
  /** From the project plan (`.coop/plan.md`) or the README; null when there is none. */
  description: string | null;
  /** Absolute folder of the project on this computer. */
  path: string;
  repository: { url: string; defaultBranch: string | null } | null;
  /** Detected technologies, e.g. "TypeScript", "React", ".NET". */
  stack: string[];
  agents: AboutAgent[];
}

export interface ApiClient {
  listProjects(): Promise<ProjectSummary[]>;
  /** Null when the project is not registered. */
  getAbout(projectId: string): Promise<ProjectAbout | null>;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
