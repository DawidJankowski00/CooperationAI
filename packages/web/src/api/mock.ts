import type { ApiClient, ProjectAbout } from './contract.js';

/** Example projects for development and the browser tests, until the server exists (CA-05). */
export const MOCK_PROJECTS: ProjectAbout[] = [
  {
    id: 'cooperationai',
    name: 'CooperationAI',
    description:
      'A local web app and command line tool that lets several AI coding agents work on one project together.',
    path: 'C:\\dev\\CooperationAI',
    repository: { url: 'https://github.com/example/CooperationAI', defaultBranch: 'main' },
    stack: ['TypeScript', 'Node.js', 'React', 'Vite', 'pnpm'],
    agents: [
      {
        agentId: 'claude-code',
        tool: 'Claude Code',
        family: 'claude',
        model: null,
        connection: 'files',
      },
      {
        agentId: 'antigravity',
        tool: 'Antigravity',
        family: 'gemini',
        model: 'Gemini 3',
        connection: 'files',
      },
    ],
  },
  {
    id: 'demo-shop',
    name: 'Demo shop',
    description: null,
    path: 'C:\\dev\\demo-shop',
    repository: null,
    stack: [],
    agents: [],
  },
];

export function mockApi(projects: readonly ProjectAbout[] = MOCK_PROJECTS): ApiClient {
  return {
    listProjects: () => Promise.resolve(projects.map(({ id, name }) => ({ id, name }))),
    getAbout: (projectId) => Promise.resolve(projects.find((p) => p.id === projectId) ?? null),
  };
}
