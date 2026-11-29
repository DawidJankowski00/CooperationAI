import type {
  ApiClient,
  GraphData,
  ImportIssuesResponse,
  IssueItem,
  ProgressSnapshot,
  ProjectAbout,
} from './contract.js';

/** Example projects for development and the browser tests (`vite --mode mock`). */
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

const MOCK_PROGRESS: Record<string, ProgressSnapshot> = {
  cooperationai: {
    projectName: 'CooperationAI',
    notes: '- 2026-11-29: Default local port 4747 agreed.',
    agents: [
      {
        agentId: 'claude-code',
        tool: 'Claude Code',
        family: 'claude',
        model: null,
        liveness: 'active',
        lastSeen: new Date(Date.now() - 12 * 60_000).toISOString(),
        work: [{ taskId: 'CA-02', title: 'Dependency graph', activity: 'writing' }],
      },
      {
        agentId: 'antigravity',
        tool: 'Antigravity',
        family: 'gemini',
        model: 'Gemini 3',
        liveness: 'stale',
        lastSeen: new Date(Date.now() - 45 * 60_000).toISOString(),
        work: [{ taskId: 'CA-03', title: 'Agents & review rule', activity: 'reviewing' }],
      },
      {
        agentId: 'codex',
        tool: 'Codex',
        family: 'gpt',
        model: null,
        liveness: 'active',
        lastSeen: new Date(Date.now() - 2 * 60_000).toISOString(),
        work: [],
      },
    ],
    progress: {
      totalDays: 5.5,
      mergedDays: 1.5,
      acceptedDays: 2.5,
      percent: 27,
      percentAccepted: 45,
      ids: ['CA-00', 'CA-01', 'CA-02', 'CA-03', 'CA-04', 'CA-05'],
      counts: {
        merged: 2,
        done: 1,
        review: 1,
        repair: 0,
        in_progress: 1,
        ready: 1,
        waiting: 1,
        blocked: 1,
        proposed: 0,
      },
      missingEstimate: [],
      proposed: ['CA-06'],
      areas: [
        {
          area: 'Core',
          totalDays: 3.5,
          mergedDays: 1.5,
          acceptedDays: 2.5,
          percent: 43,
          percentAccepted: 71,
          ids: ['CA-00', 'CA-01', 'CA-02', 'CA-03'],
        },
        {
          area: 'Web app',
          totalDays: 2,
          mergedDays: 0,
          acceptedDays: 0,
          percent: 0,
          percentAccepted: 0,
          ids: ['CA-04', 'CA-05'],
        },
      ],
      epics: [
        {
          id: 'CA-E1',
          title: 'Milestone 1 Core',
          done: false,
          totalDays: 2,
          mergedDays: 1,
          acceptedDays: 1,
          percent: 50,
          percentAccepted: 50,
          ids: ['CA-01', 'CA-02'],
        },
      ],
    },
    board: {
      tasks: [
        {
          id: 'CA-00',
          title: 'Monorepo',
          area: 'Core',
          kind: 'task',
          parent: null,
          status: 'done',
          state: 'merged',
          assignee: null,
          author: 'claude-code',
          author_family: 'claude',
          reviewer: 'antigravity',
          reviewer_family: 'gemini',
          estimate: '0.5d',
          round: 0,
          merged: '3a4ea7d',
          waits: { tasks: [], questions: [] },
          checklist: { done: 5, total: 5 },
          origin: 'owner',
          blocked_reason: null,
        },
        {
          id: 'CA-01',
          title: 'Task files',
          area: 'Core',
          kind: 'task',
          parent: 'CA-E1',
          status: 'done',
          state: 'merged',
          assignee: null,
          author: 'claude-code',
          author_family: 'claude',
          reviewer: 'antigravity',
          reviewer_family: 'gemini',
          estimate: '1d',
          round: 1,
          merged: 'f7741c5',
          waits: { tasks: [], questions: [] },
          checklist: { done: 5, total: 5 },
          origin: 'owner',
          blocked_reason: null,
        },
        {
          id: 'CA-02',
          title: 'Dependency graph',
          area: 'Core',
          kind: 'task',
          parent: 'CA-E1',
          status: 'in_progress',
          state: 'in_progress',
          assignee: null,
          author: 'claude-code',
          author_family: 'claude',
          reviewer: null,
          reviewer_family: null,
          estimate: '1d',
          round: 0,
          merged: null,
          waits: { tasks: [], questions: [] },
          checklist: { done: 3, total: 5 },
          origin: 'owner',
          blocked_reason: null,
        },
        {
          id: 'CA-03',
          title: 'Agents & review rule',
          area: 'Core',
          kind: 'task',
          parent: null,
          status: 'review',
          state: 'review',
          assignee: null,
          author: 'claude-code',
          author_family: 'claude',
          reviewer: 'antigravity',
          reviewer_family: 'gemini',
          estimate: '1d',
          round: 0,
          merged: null,
          waits: { tasks: [], questions: [] },
          checklist: { done: 5, total: 5 },
          origin: 'owner',
          blocked_reason: null,
        },
        {
          id: 'CA-04',
          title: 'Config & registry',
          area: 'Web app',
          kind: 'task',
          parent: null,
          status: 'done',
          state: 'done',
          assignee: null,
          author: 'antigravity',
          author_family: 'gemini',
          reviewer: 'claude-code',
          reviewer_family: 'claude',
          estimate: '1d',
          round: 0,
          merged: null,
          waits: { tasks: [], questions: [] },
          checklist: { done: 4, total: 4 },
          origin: 'agent:claude-code',
          blocked_reason: null,
        },
        {
          id: 'CA-05',
          title: 'Progress view',
          area: 'Web app',
          kind: 'task',
          parent: null,
          status: 'todo',
          state: 'waiting',
          assignee: null,
          author: null,
          author_family: null,
          reviewer: null,
          reviewer_family: null,
          estimate: '1d',
          round: 0,
          merged: null,
          waits: { tasks: ['CA-02'], questions: ['Q1'] },
          checklist: { done: 0, total: 5 },
          origin: 'owner',
          blocked_reason: null,
        },
        {
          id: 'CA-06',
          title: 'Proposed helper',
          area: 'Web app',
          kind: 'task',
          parent: null,
          status: 'proposed',
          state: 'proposed',
          assignee: null,
          author: null,
          author_family: null,
          reviewer: null,
          reviewer_family: null,
          estimate: '0.5d',
          round: 0,
          merged: null,
          waits: { tasks: [], questions: [] },
          checklist: { done: 0, total: 3 },
          origin: 'agent:antigravity',
          blocked_reason: null,
        },
        {
          id: 'CA-07',
          title: 'Blocked decision',
          area: 'Core',
          kind: 'task',
          parent: null,
          status: 'blocked',
          state: 'blocked',
          assignee: null,
          author: 'claude-code',
          author_family: 'claude',
          reviewer: null,
          reviewer_family: null,
          estimate: '0.5d',
          round: 1,
          merged: null,
          waits: { tasks: [], questions: [] },
          checklist: { done: 2, total: 4 },
          origin: 'owner',
          blocked_reason: 'Owner needs to pick storage format',
        },
      ],
      problems: [{ file: 'CA-99-broken.md', line: 3, reason: 'Invalid status value.' }],
      graphProblems: [],
      ready: [],
      queue: [['CA-02', 'CA-03', 'CA-04'], ['CA-07'], ['CA-05']],
      criticalPath: { ids: ['CA-02', 'CA-05'], days: 2 },
      questions: [
        {
          id: 'Q1',
          text: '**Q1 — default trusted skill sources.**',
          answer: null,
          answered: false,
          line: 10,
        },
      ],
    },
  },
  'demo-shop': {
    projectName: 'Demo shop',
    notes: '',
    agents: [],
    progress: {
      totalDays: 0,
      mergedDays: 0,
      acceptedDays: 0,
      percent: 0,
      percentAccepted: 0,
      ids: [],
      counts: {
        merged: 0,
        done: 0,
        review: 0,
        repair: 0,
        in_progress: 0,
        ready: 0,
        waiting: 0,
        blocked: 0,
        proposed: 0,
      },
      missingEstimate: [],
      proposed: [],
      areas: [],
      epics: [],
    },
    board: {
      tasks: [],
      problems: [],
      graphProblems: [],
      ready: [],
      queue: [],
      criticalPath: { ids: [], days: 0 },
      questions: [],
    },
  },
};

/** Dependencies of the example tasks (the board only lists the unmerged ones). */
const MOCK_DEPENDS: Record<string, string[]> = {
  'CA-01': ['CA-00'],
  'CA-02': ['CA-00'],
  'CA-03': ['CA-01'],
  'CA-04': ['CA-01'],
  'CA-05': ['CA-02'],
  'CA-07': ['CA-03'],
};

function mockGraph(projectId: string): GraphData | null {
  const progress = MOCK_PROGRESS[projectId];
  if (!progress) return null;
  return {
    projectName: progress.projectName,
    tasks: progress.board.tasks.map((t) => ({
      id: t.id,
      title: t.title,
      kind: t.kind,
      parent: t.parent,
      state: t.state,
      dependsOn: MOCK_DEPENDS[t.id] ?? [],
      estimate: t.estimate,
      author: t.author,
      reviewer: t.reviewer,
      area: t.area,
    })),
    criticalPath: progress.board.criticalPath.ids,
  };
}

const INITIAL_MOCK_ISSUES: Record<string, IssueItem[]> = {
  cooperationai: [
    {
      number: 42,
      title: 'Add keyboard shortcuts help dialog',
      body: 'Users want a `?` shortcut that lists available navigation keys.',
      url: 'https://github.com/example/CooperationAI/issues/42',
      labels: ['coop', 'ui'],
      state: 'OPEN',
      author: 'alice',
      createdAt: '2026-11-28T10:00:00Z',
      taskId: 'CA-02',
      taskStatus: 'in_progress',
    },
    {
      number: 43,
      title: 'Export progress report to CSV',
      body: 'Allow downloading task statuses and estimates as CSV from the Progress view.',
      url: 'https://github.com/example/CooperationAI/issues/43',
      labels: ['coop', 'export'],
      state: 'OPEN',
      author: 'bob',
      createdAt: '2026-11-29T08:30:00Z',
      taskId: null,
      taskStatus: null,
    },
    {
      number: 44,
      title: 'Remember last selected label filter',
      body: 'Keep the custom GitHub issue label filter in local storage.',
      url: 'https://github.com/example/CooperationAI/issues/44',
      labels: ['coop'],
      state: 'OPEN',
      author: 'carol',
      createdAt: '2026-11-29T11:15:00Z',
      taskId: null,
      taskStatus: null,
    },
  ],
  'demo-shop': [],
};

export function mockApi(projects: readonly ProjectAbout[] = MOCK_PROJECTS): ApiClient {
  const issuesByProject = new Map<string, IssueItem[]>(
    Object.entries(INITIAL_MOCK_ISSUES).map(([id, list]) => [
      id,
      list.map((item) => ({ ...item })),
    ]),
  );
  let nextMockTaskNum = 10;

  return {
    listProjects: () => Promise.resolve(projects.map(({ id, name }) => ({ id, name }))),
    getAbout: (projectId) => Promise.resolve(projects.find((p) => p.id === projectId) ?? null),
    getProgressSnapshot: (projectId) => Promise.resolve(MOCK_PROGRESS[projectId] ?? null),
    getGraph: (projectId) => Promise.resolve(mockGraph(projectId)),
    getIssues: (projectId, label) => {
      const project = projects.find((p) => p.id === projectId);
      if (!project) return Promise.resolve(null);
      const activeLabel = label?.trim() || 'coop';
      const all = issuesByProject.get(projectId) ?? [];
      const filtered = all.filter((i) => i.labels.includes(activeLabel)).map((i) => ({ ...i }));
      return Promise.resolve({
        projectName: project.name,
        label: activeLabel,
        autoImportMinutes: 0,
        issues: filtered,
      });
    },
    importIssues: (projectId, options = {}): Promise<ImportIssuesResponse> => {
      const activeLabel = options.label?.trim() || 'coop';
      const all = issuesByProject.get(projectId) ?? [];
      const targets = all.filter(
        (i) =>
          i.labels.includes(activeLabel) &&
          (options.issueNumber === undefined || i.number === options.issueNumber),
      );
      const results: ImportIssuesResponse['results'] = [];
      let importedCount = 0;
      for (const issue of targets) {
        if (issue.taskId) {
          results.push({
            issueNumber: issue.number,
            taskId: issue.taskId,
            status: issue.taskStatus ?? 'todo',
            created: false,
          });
        } else {
          const taskId = `CA-${String(nextMockTaskNum++).padStart(2, '0')}`;
          issue.taskId = taskId;
          issue.taskStatus = 'todo';
          importedCount++;
          results.push({ issueNumber: issue.number, taskId, status: 'todo', created: true });
        }
      }
      return Promise.resolve({
        label: activeLabel,
        importedCount,
        skippedCount: results.length - importedCount,
        results,
      });
    },
    subscribeEvents: () => () => undefined,
  };
}
