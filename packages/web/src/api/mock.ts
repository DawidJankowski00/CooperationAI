import type { CoopEvent, TaskStatus, WorkMode } from '@cooperationai/core';
import {
  ApiError,
  type AgentTaskApprovalSettings,
  type ApiClient,
  type InstalledSkill,
  type SkillProposal,
  type DispatchSnapshot,
  type DispatchTask,
  type GraphData,
  type ImportIssuesResponse,
  type InboxTask,
  type IssueItem,
  type ProgressSnapshot,
  type ProjectAbout,
  type RunHistory,
  type RunRecord,
  type AutoDispatchStatus,
  type ChecksState,
  type WorktreesView,
  type AppInfo,
  type RunsConfig,
  type TaskDetailSnapshot,
} from './contract.js';

/** Example projects for development and the browser tests (`vite --mode mock`). */
export const MOCK_PROJECTS: ProjectAbout[] = [
  {
    id: 'cooperationai',
    name: 'CooperationAI',
    description:
      'A local web app and command line tool that lets several AI coding agents work on one project together.',
    path: 'C:\\dev\\CooperationAI',
    workMode: 'safe',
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
    workMode: 'safe',
    repository: null,
    stack: [],
    agents: [],
  },
];

const MOCK_PROGRESS: Record<string, ProgressSnapshot> = {
  cooperationai: {
    projectName: 'CooperationAI',
    notes: '- 2026-11-29: Default local port 4747 agreed.',
    issueFailures: [
      { issue: 17, taskId: 'CA-01', reason: 'gh: HTTP 502', at: '2026-11-29T10:00:00Z' },
    ],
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

const MOCK_FILES: Record<string, string[]> = {
  'CA-01': ['packages/core/src/tasks/**'],
  'CA-02': ['packages/core/src/graph/**'],
  'CA-03': ['packages/core/src/agents/**'],
  'CA-04': ['packages/core/src/config/**'],
  'CA-05': ['packages/web/src/progress/**'],
  'CA-06': ['packages/web/src/progress/**'],
  'CA-07': ['packages/web/src/about/**'],
};

function buildInitialMockTasks(projectId: string): {
  tasks: DispatchTask[];
  bodies: Map<string, string>;
  events: Map<string, CoopEvent[]>;
} {
  const progress = MOCK_PROGRESS[projectId];
  if (!progress) return { tasks: [], bodies: new Map(), events: new Map() };
  const tasks: DispatchTask[] = progress.board.tasks.map((t) => ({
    id: t.id,
    title: t.title,
    area: t.area,
    kind: t.kind,
    parent: t.parent,
    origin: t.origin ?? 'owner',
    status: t.status,
    assignee: t.assignee,
    author: t.author,
    author_family: t.author_family,
    reviewer: t.reviewer,
    reviewer_family: t.reviewer_family,
    depends_on: MOCK_DEPENDS[t.id] ?? [],
    blocked_by: t.waits.questions,
    files: MOCK_FILES[t.id] ?? [],
    estimate: t.estimate,
    branch:
      t.status === 'in_progress' || t.status === 'review' ? `feat/${t.id.toLowerCase()}` : null,
    worktree:
      t.status === 'in_progress' || t.status === 'review'
        ? `C:\\dev\\CooperationAI-wt\\${t.id}`
        : null,
    round: t.round,
    merged: t.merged,
    issue: null,
    blocked_reason: t.blocked_reason ?? null,
    work_mode: null,
    state: t.state,
    waits: t.waits,
  }));

  if (projectId === 'cooperationai') {
    tasks.push(
      {
        id: 'CA-08',
        title: 'Task editor panel',
        area: 'Web app',
        kind: 'task',
        parent: null,
        origin: 'owner',
        status: 'todo',
        assignee: null,
        author: null,
        author_family: null,
        reviewer: null,
        reviewer_family: null,
        depends_on: ['CA-01'],
        blocked_by: [],
        files: ['packages/web/src/shared/**'],
        estimate: '1d',
        branch: null,
        worktree: null,
        round: 0,
        merged: null,
        issue: null,
        blocked_reason: null,
        work_mode: null,
        state: 'ready',
        waits: { tasks: [], questions: [] },
      },
      {
        id: 'CA-09',
        title: 'Shared toolbar controls',
        area: 'Web app',
        kind: 'task',
        parent: null,
        origin: 'owner',
        status: 'todo',
        assignee: null,
        author: null,
        author_family: null,
        reviewer: null,
        reviewer_family: null,
        depends_on: ['CA-01'],
        blocked_by: [],
        files: ['packages/web/src/shared/**'],
        estimate: '0.5d',
        branch: null,
        worktree: null,
        round: 0,
        merged: null,
        issue: null,
        blocked_reason: null,
        work_mode: null,
        state: 'ready',
        waits: { tasks: [], questions: [] },
      },
    );
  }

  const bodies = new Map<string, string>();
  const events = new Map<string, CoopEvent[]>();
  for (const t of tasks) {
    bodies.set(
      t.id,
      `# ${t.id} — ${t.title}\n\n## Goal\n\nDeliver ${t.title.toLowerCase()} with tests.\n\n## Scope\n\n- [x] Core module\n- [ ] UI integration\n\n## Log (author)\n\n${t.author ? `Implemented by ${t.author}.` : 'Not started yet.'}\n${t.status === 'review' ? '\n## Review round 1 (antigravity, gemini)\n\nChecking scope and sabotage proofs.\n' : ''}`,
    );
    events.set(t.id, [
      {
        at: '2026-11-29T10:00:00Z',
        type: 'task_created',
        actor: 'owner',
        task_id: t.id,
        to: 'todo',
      },
      ...(t.author
        ? [
            {
              at: '2026-11-29T11:00:00Z',
              type: 'status_change' as const,
              actor: t.author,
              ...(t.author_family ? { actor_family: t.author_family } : {}),
              task_id: t.id,
              from: 'todo',
              to: t.status,
              note: 'take',
            },
          ]
        : []),
    ]);
  }
  return { tasks, bodies, events };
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

/** Example worktrees (CA-45): one in work, one of a merged task, one leftover folder. */
function mockWorktrees(projectId: string): WorktreesView {
  const folder = 'C:\\dev\\CooperationAI-wt';
  const base = {
    dir: null,
    folder,
    freeBytes: 12 * 1024 ** 3,
    defaultFolder: folder,
    defaultFreeBytes: 12 * 1024 ** 3,
  };
  if (projectId !== 'cooperationai') return { ...base, worktrees: [] };
  return {
    ...base,
    worktrees: [
      {
        path: `${folder}\\CA-00`,
        kind: 'leftover',
        branch: null,
        task: null,
        removable: true,
        unused: true,
        reason: null,
      },
      {
        path: `${folder}\\CA-01`,
        kind: 'worktree',
        branch: 'feat/task-files',
        task: { id: 'CA-01', title: 'Task file format', status: 'done', merged: true },
        removable: true,
        unused: true,
        reason: null,
      },
      {
        path: `${folder}\\CA-02`,
        kind: 'worktree',
        branch: 'feat/graph',
        task: { id: 'CA-02', title: 'Dependency graph', status: 'in_progress', merged: false },
        removable: false,
        unused: false,
        reason: 'CA-02 is not merged yet (in_progress)',
      },
    ],
  };
}

/** Example run history of the example project (CA-32): three runs on two tasks. */
function mockRunHistory(projectId: string): RunHistory {
  if (projectId !== 'cooperationai') return { runs: [], byAgent: [], byTask: [] };
  const base = {
    projectId,
    family: 'claude',
    command: 'claude',
    args: ['-p'],
    cwd: 'C:/dev/CooperationAI-wt/CA-08',
    pid: null,
  };
  const zero = { succeeded: 0, failed: 0, stopped: 0, running: 0 };
  return {
    runs: [
      {
        ...base,
        id: 'ca-08-20261130101500-c3',
        taskId: 'CA-08',
        agentId: 'codex',
        family: 'gpt',
        command: 'codex',
        args: ['exec', '-'],
        role: 'reviewer',
        status: 'failed',
        startedAt: '2026-11-30T10:15:00.000Z',
        finishedAt: '2026-11-30T10:16:30.000Z',
        exitCode: 1,
        logFile: '.coop/runs/ca-08-20261130101500-c3.log',
        durationMs: 90_000,
        tokens: { input: 25_000, output: 200 },
      },
      {
        ...base,
        id: 'ca-08-20261130100000-b2',
        taskId: 'CA-08',
        agentId: 'claude-code',
        role: 'author',
        status: 'succeeded',
        startedAt: '2026-11-30T10:00:00.000Z',
        finishedAt: '2026-11-30T10:12:30.000Z',
        exitCode: 0,
        logFile: '.coop/runs/ca-08-20261130100000-b2.log',
        durationMs: 750_000,
        tokens: { input: 1_200, output: 340 },
      },
      {
        ...base,
        id: 'ca-07-20261129160000-a1',
        taskId: 'CA-07',
        agentId: 'claude-code',
        role: 'author',
        status: 'stopped',
        startedAt: '2026-11-29T16:00:00.000Z',
        finishedAt: '2026-11-29T16:05:00.000Z',
        exitCode: null,
        logFile: '.coop/runs/ca-07-20261129160000-a1.log',
        durationMs: 300_000,
        tokens: null,
      },
    ],
    byAgent: [
      {
        agentId: 'claude-code',
        runs: 2,
        ...zero,
        succeeded: 1,
        stopped: 1,
        totalDurationMs: 1_050_000,
        averageDurationMs: 525_000,
        tokens: { input: 1_200, output: 340 },
      },
      {
        agentId: 'codex',
        runs: 1,
        ...zero,
        failed: 1,
        totalDurationMs: 90_000,
        averageDurationMs: 90_000,
        tokens: { input: 25_000, output: 200 },
      },
    ],
    byTask: [
      {
        taskId: 'CA-07',
        title: 'Web app: Progress view with who is doing what',
        reviewRounds: 0,
        runs: 1,
        ...zero,
        stopped: 1,
        totalDurationMs: 300_000,
        averageDurationMs: 300_000,
        tokens: null,
      },
      {
        taskId: 'CA-08',
        title: 'Web app: dependency graph',
        reviewRounds: 1,
        runs: 2,
        ...zero,
        succeeded: 1,
        failed: 1,
        totalDurationMs: 840_000,
        averageDurationMs: 420_000,
        tokens: { input: 26_200, output: 540 },
      },
    ],
  };
}

export function mockApi(projects: readonly ProjectAbout[] = MOCK_PROJECTS): ApiClient {
  const stateByProject = new Map(projects.map((p) => [p.id, buildInitialMockTasks(p.id)]));
  const issuesByProject = new Map<string, IssueItem[]>(
    Object.entries(INITIAL_MOCK_ISSUES).map(([id, list]) => [
      id,
      list.map((item) => ({ ...item })),
    ]),
  );
  const runsByProject = new Map<string, RunRecord[]>(projects.map((p) => [p.id, []]));
  const runLogs = new Map<string, string>();
  const runsConfigByProject = new Map<string, RunsConfig>(
    projects.map((p) => [p.id, { maxParallel: 2, permissionFlags: {} }]),
  );
  const autoByProject = new Map<string, AutoDispatchStatus>(
    projects.map((p) => [p.id, { enabled: false, agents: [], skippedAgents: [], lastTick: null }]),
  );
  const worktreesByProject = new Map<string, WorktreesView>(
    projects.map((p) => [p.id, mockWorktrees(p.id)]),
  );
  let updateCheck = true;
  const appInfo = (): AppInfo => ({
    version: '0.2.0',
    canStop: true,
    activeRuns: 0,
    updates: {
      enabled: updateCheck,
      checkedAt: '2026-12-01T09:00:00.000Z',
      latest: '0.3.0',
      newer: updateCheck,
    },
    outdatedProjects: [{ id: 'demo-shop', name: 'Demo shop', path: 'C:\\dev\\demo-shop' }],
  });
  let computerDir: string | null = null;
  const computer = () => ({
    worktreesDir: computerDir,
    freeBytes: computerDir ? 800 * 1024 ** 3 : null,
  });
  const requireFullPath = (dir: string | null) => {
    if (dir !== null && !/^([a-z]:[\\/]|\/)/i.test(dir))
      throw new ApiError(`Give a full path (for example D:\\worktrees), not "${dir}".`, 409);
  };
  /** Where the example worktrees go: the project's own folder, the default one, or none. */
  const placeWorktrees = (view: WorktreesView) => {
    const under = (dir: string) => `${dir.replace(/[\\/]+$/, '')}\\CooperationAI-wt`;
    view.defaultFolder = computerDir ? under(computerDir) : 'C:\\dev\\CooperationAI-wt';
    view.defaultFreeBytes = computerDir ? 800 * 1024 ** 3 : 12 * 1024 ** 3;
    view.folder = view.dir ? under(view.dir) : view.defaultFolder;
    view.freeBytes = view.dir ? 500 * 1024 ** 3 : view.defaultFreeBytes;
  };
  const modeByProject = new Map<string, WorkMode>(projects.map((p) => [p.id, p.workMode]));
  let checksState: ChecksState = {
    status: 'idle',
    startedAt: null,
    finishedAt: null,
    commit: null,
    current: null,
    results: [],
    message: null,
  };
  let nextMockId = 10;
  let nextRunSeq = 1;

  const findTask = (projectId: string, taskId: string) => {
    const store = stateByProject.get(projectId);
    const wanted = taskId.trim().toUpperCase();
    const task = store?.tasks.find((t) => t.id === wanted);
    if (!store || !task) throw new ApiError(`Task ${wanted} not found.`, 404);
    return { store, task };
  };

  // The owner's inbox (CA-23): what was seen, and the approval setting, per project.
  const seenByProject = new Map<string, Set<string>>(projects.map((p) => [p.id, new Set()]));
  const approvalByProject = new Map<string, AgentTaskApprovalSettings>(
    projects.map((p) => [p.id, { requireApproval: false, requireApprovalForFirstPlan: true }]),
  );
  const inboxTask = (t: DispatchTask): InboxTask => ({
    id: t.id,
    title: t.title,
    kind: t.kind,
    status: t.status,
    origin: t.origin,
    parent: t.parent,
    estimate: t.estimate,
    depends_on: t.depends_on,
    area: t.area,
  });

  // Skills (CA-17): installed skills and proposals per project.
  const skillsByProject = new Map<
    string,
    { installed: InstalledSkill[]; proposals: SkillProposal[] }
  >(
    projects.map((p) => [
      p.id,
      {
        installed: [
          {
            name: 'coop-plan',
            source: 'cooperationai',
            commit: null,
            paths: ['.claude/skills/coop-plan'],
            hasScripts: false,
            own: true,
          },
          {
            name: 'react-best-practices',
            source: 'vercel-labs/agent-skills',
            commit: '1a2b3c4d5e6f7a8b9c0d',
            paths: ['.claude/skills/react-best-practices'],
            hasScripts: false,
            own: false,
          },
        ],
        proposals: [
          {
            name: 'vite-turbo',
            source: 'someone/skills',
            commit: 'f00dfeedf00dfeedf00d',
            path: 'skills/vite-turbo',
            description: 'Faster Vite builds',
            installs: 1200,
            reason: 'vite',
            preview:
              '---\nname: vite-turbo\ndescription: Faster Vite builds\n---\n\nRun scripts/setup.sh before building.',
            files: ['scripts/setup.sh', 'SKILL.md'],
            hasScripts: true,
          },
        ],
      },
    ]),
  );
  const skillsOf = (projectId: string) => {
    const state = skillsByProject.get(projectId);
    if (!state) throw new ApiError('Project not found.', 404);
    return state;
  };

  return {
    getSkills: (projectId) => {
      const state = skillsByProject.get(projectId);
      return Promise.resolve(
        state
          ? {
              installed: state.installed.map((s) => ({ ...s })),
              proposals: state.proposals.map((s) => ({ ...s })),
              trustedSources: ['anthropics/skills', 'openai/skills', 'vercel-labs/agent-skills'],
            }
          : null,
      );
    },
    searchSkills: (projectId) => {
      const state = skillsOf(projectId);
      return Promise.resolve({
        terms: ['react', 'vite'],
        installed: [],
        proposed: state.proposals.map((s) => ({ name: s.name, source: s.source })),
        errors: [],
      });
    },
    installSkill: (projectId, source, name) => {
      const state = skillsOf(projectId);
      const proposal = state.proposals.find((s) => s.source === source && s.name === name);
      if (!proposal) return Promise.reject(new ApiError(`${name} not found in ${source}`, 409));
      state.proposals = state.proposals.filter((s) => s !== proposal);
      state.installed.push({
        name,
        source,
        commit: proposal.commit,
        paths: [`.claude/skills/${name}`],
        hasScripts: proposal.hasScripts,
        own: false,
      });
      return Promise.resolve();
    },
    dismissSkill: (projectId, source, name) => {
      const state = skillsOf(projectId);
      state.proposals = state.proposals.filter((s) => !(s.source === source && s.name === name));
      return Promise.resolve();
    },
    checkSkillUpdate: (projectId, name) => {
      const skill = skillsOf(projectId).installed.find((s) => s.name === name);
      if (!skill || skill.own)
        return Promise.reject(
          new ApiError(`${name} is not a skill installed from another source`, 409),
        );
      return Promise.resolve({
        name,
        source: skill.source,
        from: skill.commit ?? '',
        to: 'abcdef1234567890abcd',
        upToDate: false,
        diff: ['SKILL.md:', '  - Prefer class components.', '  + Prefer function components.'],
      });
    },
    updateSkill: (projectId, name) => {
      const skill = skillsOf(projectId).installed.find((s) => s.name === name);
      if (skill) skill.commit = 'abcdef1234567890abcd';
      return Promise.resolve();
    },
    removeSkill: (projectId, name) => {
      const state = skillsOf(projectId);
      state.installed = state.installed.filter((s) => s.name !== name || s.own);
      return Promise.resolve();
    },
    getInbox: (projectId) => {
      const store = stateByProject.get(projectId);
      const seen = seenByProject.get(projectId);
      const agentTasks = approvalByProject.get(projectId);
      if (!store || !seen || !agentTasks) return Promise.resolve(null);
      return Promise.resolve({
        proposed: store.tasks.filter((t) => t.status === 'proposed').map(inboxTask),
        newFromAgent: store.tasks
          .filter(
            (t) =>
              t.origin.startsWith('agent:') &&
              t.status !== 'proposed' &&
              !t.merged &&
              !seen.has(t.id),
          )
          .map(inboxTask),
        agentTasks: { ...agentTasks },
      });
    },
    inboxAction: (projectId, action, ids) => {
      const store = stateByProject.get(projectId);
      const seen = seenByProject.get(projectId);
      if (!store || !seen) return Promise.reject(new ApiError('Project not found.', 404));
      const wanted = ids.map((id) => id.trim().toUpperCase());
      if (wanted.length === 0) return Promise.reject(new ApiError('ids: Too small', 400));
      for (const id of wanted) {
        const task = store.tasks.find((t) => t.id === id);
        if (!task) return Promise.reject(new ApiError(`There is no task ${id}.`, 404));
        if (action !== 'seen' && task.status !== 'proposed')
          return Promise.reject(new ApiError(`${id} is ${task.status}, not a proposal.`, 409));
      }
      if (action === 'reject') {
        store.tasks = store.tasks.filter((t) => !wanted.includes(t.id));
      } else {
        for (const id of wanted) {
          const task = store.tasks.find((t) => t.id === id);
          if (action === 'accept' && task) {
            task.status = 'todo';
            task.state = 'ready';
          }
          seen.add(id);
        }
      }
      return Promise.resolve(wanted);
    },
    setAgentTaskApproval: (projectId, change) => {
      const current = approvalByProject.get(projectId);
      if (!current) return Promise.reject(new ApiError('Project not found.', 404));
      const next = { ...current, ...change };
      approvalByProject.set(projectId, next);
      return Promise.resolve({ ...next });
    },
    listProjects: () => Promise.resolve(projects.map(({ id, name }) => ({ id, name }))),
    getAbout: (projectId) => {
      const project = projects.find((p) => p.id === projectId);
      return Promise.resolve(
        project ? { ...project, workMode: modeByProject.get(projectId) ?? 'safe' } : null,
      );
    },
    setWorkMode: (projectId, mode) => {
      if (!modeByProject.has(projectId))
        return Promise.reject(new ApiError('Project not found.', 404));
      modeByProject.set(projectId, mode);
      return Promise.resolve(mode);
    },
    getProgressSnapshot: (projectId) => Promise.resolve(MOCK_PROGRESS[projectId] ?? null),
    getGraph: (projectId) => Promise.resolve(mockGraph(projectId)),
    getTaskDetail: (projectId, taskId): Promise<TaskDetailSnapshot | null> => {
      const project = projects.find((p) => p.id === projectId);
      const progress = MOCK_PROGRESS[projectId];
      const store = stateByProject.get(projectId);
      if (!project || !progress || !store) return Promise.resolve(null);
      const wanted = taskId.trim().toUpperCase();
      const task = store.tasks.find((t) => t.id === wanted);
      if (!task) return Promise.resolve(null);
      const rawBody = store.bodies.get(task.id) ?? '';
      return Promise.resolve({
        projectName: project.name,
        projectPath: project.path,
        workMode: modeByProject.get(projectId) ?? 'safe',
        task: { ...task },
        state: task.state,
        waits: task.waits,
        checklist: { done: 1, total: 2 },
        events: [...(store.events.get(task.id) ?? [])],
        ...(task.origin.startsWith('issue:') ? { untrustedContent: rawBody } : { body: rawBody }),
        agents: progress.agents,
      });
    },
    getDispatchSnapshot: (projectId): Promise<DispatchSnapshot | null> => {
      const project = projects.find((p) => p.id === projectId);
      const progress = MOCK_PROGRESS[projectId];
      const store = stateByProject.get(projectId);
      if (!project || !progress || !store) return Promise.resolve(null);
      return Promise.resolve({
        projectName: project.name,
        projectPath: project.path,
        workMode: modeByProject.get(projectId) ?? 'safe',
        tasks: store.tasks.map((t) => ({ ...t })),
        agents: progress.agents,
      });
    },
    assignTask: (projectId, taskId, assignee) => {
      const { store, task } = findTask(projectId, taskId);
      task.assignee = assignee;
      store.events.get(task.id)?.push({
        at: new Date().toISOString(),
        type: 'status_change',
        actor: 'owner',
        task_id: task.id,
        from: task.status,
        to: task.status,
        note: assignee ? `assign:${assignee}` : 'unassign',
      });
      return Promise.resolve();
    },
    reserveReviewerFamily: (projectId, taskId, family) => {
      const { store, task } = findTask(projectId, taskId);
      const cleaned = family === null ? null : family.trim().toLowerCase();
      const authorFam = task.author_family?.toLowerCase() ?? null;
      if (cleaned !== null && authorFam !== null && cleaned === authorFam) {
        return Promise.reject(
          new ApiError(
            `Reviewer family cannot be "${cleaned}": ${task.id} was written by the "${authorFam}" family. Choose another model family.`,
            409,
          ),
        );
      }
      task.reviewer_family = cleaned;
      store.events.get(task.id)?.push({
        at: new Date().toISOString(),
        type: 'note',
        actor: 'owner',
        task_id: task.id,
        note: cleaned ? `reviewer_family:${cleaned}` : 'reviewer_family:clear',
      });
      return Promise.resolve();
    },
    acceptTask: (projectId, taskId) => {
      const { task } = findTask(projectId, taskId);
      task.status = 'todo';
      task.state = 'ready';
      return Promise.resolve();
    },
    releaseTask: (projectId, taskId) => {
      const { task } = findTask(projectId, taskId);
      if (task.status === 'review') {
        task.reviewer = null;
        task.reviewer_family = null;
      } else {
        task.status = 'todo';
        task.state = 'ready';
        task.author = null;
        task.author_family = null;
      }
      return Promise.resolve();
    },
    blockTask: (projectId, taskId, reason) => {
      const { task } = findTask(projectId, taskId);
      task.status = 'blocked';
      task.state = 'blocked';
      task.blocked_reason = reason;
      return Promise.resolve();
    },
    // The same rules as the core's set_status, for the example data (CA-44).
    setTaskStatus: (projectId, taskId, to: TaskStatus) => {
      const { task } = findTask(projectId, taskId);
      if (task.merged) return Promise.reject(new ApiError(`${task.id} is already merged.`, 409));
      if (task.status === to)
        return Promise.reject(new ApiError(`${task.id} is already ${to}.`, 409));
      if ((to === 'in_progress' || to === 'review' || to === 'repair') && !task.author) {
        return Promise.reject(
          new ApiError(
            `${task.id} has no author yet: assign it or let an agent take it first.`,
            409,
          ),
        );
      }
      task.status = to;
      task.state = to === 'todo' ? 'ready' : to;
      task.blocked_reason = null;
      if (to === 'todo') {
        task.author = null;
        task.author_family = null;
        task.reviewer = null;
        task.reviewer_family = null;
      }
      return Promise.resolve();
    },
    unblockTask: (projectId, taskId, to: TaskStatus) => {
      const { task } = findTask(projectId, taskId);
      task.status = to;
      task.state = to === 'todo' ? 'ready' : to;
      task.blocked_reason = null;
      return Promise.resolve();
    },
    createTask: (projectId, payload) => {
      const store = stateByProject.get(projectId);
      if (!store) return Promise.reject(new ApiError('Project not found.', 404));
      const id = `CA-${String(nextMockId++).padStart(2, '0')}`;
      const newTask: DispatchTask = {
        id,
        title: payload.title,
        area: payload.area ?? null,
        kind: 'task',
        parent: null,
        origin: 'owner',
        status: 'todo',
        assignee: null,
        author: null,
        author_family: null,
        reviewer: null,
        reviewer_family: null,
        depends_on: payload.dependsOn,
        blocked_by: [],
        files: payload.files,
        estimate: payload.estimate ?? null,
        branch: null,
        worktree: null,
        round: 0,
        merged: null,
        issue: null,
        blocked_reason: null,
        work_mode: null,
        state: payload.dependsOn.length ? 'waiting' : 'ready',
        waits: { tasks: payload.dependsOn, questions: [] },
      };
      store.tasks.push(newTask);
      store.bodies.set(
        id,
        `# ${id} — ${payload.title}\n\n## Goal\n\n${payload.goal || 'Deliver this task.'}\n\n## Scope\n\n${payload.scope.map((s) => `- [ ] ${s}`).join('\n') || '- [ ] Define scope'}\n\n## Log (author)\n`,
      );
      store.events.set(id, [
        {
          at: new Date().toISOString(),
          type: 'task_created',
          actor: 'owner',
          task_id: id,
          to: 'todo',
        },
      ]);
      return Promise.resolve({ id, status: 'todo' });
    },
    editTask: (projectId, taskId, patch) => {
      const { store, task } = findTask(projectId, taskId);
      if (patch.title !== undefined) task.title = patch.title;
      if (patch.area !== undefined) task.area = patch.area;
      if (patch.estimate !== undefined) task.estimate = patch.estimate;
      if (patch.depends_on !== undefined) task.depends_on = patch.depends_on;
      if (patch.files !== undefined) task.files = patch.files;
      if (patch.body !== undefined) store.bodies.set(task.id, patch.body);
      return Promise.resolve();
    },
    mergeTask: (projectId, taskId) => {
      const { store, task } = findTask(projectId, taskId);
      if (task.merged) {
        return Promise.reject(new ApiError(`${task.id} is already merged (${task.merged}).`, 409));
      }
      if (task.status !== 'done') {
        return Promise.reject(
          new ApiError(`Only done tasks can be merged; ${task.id} is ${task.status}.`, 409),
        );
      }
      const unmergedDeps = task.depends_on.filter((depId) => {
        const dep = store.tasks.find((t) => t.id === depId);
        return dep !== undefined && !dep.merged;
      });
      if (unmergedDeps.length > 0) {
        return Promise.reject(
          new ApiError(
            `Cannot merge ${task.id} until dependencies are merged: ${unmergedDeps.join(', ')}.`,
            409,
          ),
        );
      }
      const sha = 'm3rg3d1';
      task.merged = sha;
      task.state = 'merged';
      store.events.get(task.id)?.push({
        at: new Date().toISOString(),
        type: 'merge',
        actor: 'owner',
        task_id: task.id,
        from: task.status,
        to: task.status,
        note: sha,
      });
      return Promise.resolve({
        id: task.id,
        sha,
        branch: task.branch ?? `feat/${task.id.toLowerCase()}`,
        worktreeRemoved: true,
      });
    },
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
          const taskId = `CA-${String(nextMockId++).padStart(2, '0')}`;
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
    getRuns: (projectId, taskId) => {
      const list = runsByProject.get(projectId);
      const config = runsConfigByProject.get(projectId);
      if (!list || !config) return Promise.resolve(null);
      const wanted = taskId?.trim().toUpperCase();
      return Promise.resolve({
        runs: list.filter((r) => !wanted || r.taskId === wanted).map((r) => ({ ...r })),
        config: {
          maxParallel: config.maxParallel,
          permissionFlags: { ...config.permissionFlags },
        },
      });
    },
    getRunHistory: (projectId) =>
      Promise.resolve(runsByProject.has(projectId) ? mockRunHistory(projectId) : null),
    getRunLog: (_projectId, runId) => {
      for (const list of runsByProject.values()) {
        const found = list.find((r) => r.id === runId);
        if (found) {
          return Promise.resolve({
            id: found.id,
            status: found.status,
            output: runLogs.get(found.id) ?? '',
          });
        }
      }
      return Promise.resolve(null);
    },
    startRun: (projectId, payload) => {
      const list = runsByProject.get(projectId);
      const config = runsConfigByProject.get(projectId);
      if (!list || !config) return Promise.reject(new ApiError('Project not found.', 404));
      const { task } = findTask(projectId, payload.taskId);
      const running = list.filter((r) => r.status === 'running');
      if (running.length >= config.maxParallel) {
        return Promise.reject(
          new ApiError(
            `Parallel run limit reached (${running.length}/${config.maxParallel}).`,
            409,
          ),
        );
      }
      const id = `${task.id.toLowerCase()}-mock-${nextRunSeq++}`;
      const record: RunRecord = {
        id,
        projectId,
        taskId: task.id,
        agentId: payload.agentId,
        family: payload.family ?? 'claude',
        role: payload.role,
        command: payload.agentId,
        args: ['-p', payload.prompt ?? `Work on ${task.id}`],
        cwd: task.worktree ?? projects.find((p) => p.id === projectId)?.path ?? '.',
        pid: 40000 + nextRunSeq,
        status: 'running',
        startedAt: new Date().toISOString(),
        finishedAt: null,
        exitCode: null,
        logFile: `.coop/runs/${id}.log`,
      };
      list.unshift(record);
      runLogs.set(id, `[mock] started ${payload.agentId} (${payload.role}) on ${task.id}\n`);
      return Promise.resolve({ ...record });
    },
    stopRun: (projectId, runId) => {
      const list = runsByProject.get(projectId);
      const found = list?.find((r) => r.id === runId && r.status === 'running');
      if (!found) return Promise.reject(new ApiError(`No active run "${runId}".`, 404));
      found.status = 'stopped';
      found.finishedAt = new Date().toISOString();
      found.exitCode = 1;
      runLogs.set(runId, `${runLogs.get(runId) ?? ''}[mock] stopped by owner\n`);
      return Promise.resolve({ ...found });
    },
    setRunsConfig: (projectId, change) => {
      const current = runsConfigByProject.get(projectId);
      if (!current) return Promise.reject(new ApiError('Project not found.', 404));
      const next: RunsConfig = {
        maxParallel: change.maxParallel ?? current.maxParallel,
        permissionFlags: change.permissionFlags ?? current.permissionFlags,
      };
      runsConfigByProject.set(projectId, next);
      return Promise.resolve({
        maxParallel: next.maxParallel,
        permissionFlags: { ...next.permissionFlags },
      });
    },
    getAppInfo: () => Promise.resolve(appInfo()),
    setUpdateCheck: (enabled) => {
      updateCheck = enabled;
      return Promise.resolve(appInfo());
    },
    stopApp: () => Promise.resolve(),
    getComputerSettings: () => Promise.resolve(computer()),
    setComputerSettings: async ({ worktreesDir }) => {
      requireFullPath(worktreesDir);
      computerDir = worktreesDir;
      for (const view of worktreesByProject.values()) placeWorktrees(view);
      return Promise.resolve(computer());
    },
    getWorktrees: (projectId) => {
      const view = worktreesByProject.get(projectId);
      return Promise.resolve(view ? structuredClone(view) : null);
    },
    setWorktreesDir: async (projectId, { dir, moveExisting }) => {
      const view = worktreesByProject.get(projectId);
      if (!view) throw new ApiError('Project not found.', 404);
      requireFullPath(dir);
      view.dir = dir;
      placeWorktrees(view);
      const moved: { from: string; to: string }[] = [];
      if (moveExisting) {
        for (const w of view.worktrees) {
          if (w.kind !== 'worktree' || w.task?.merged) continue;
          const to = `${view.folder}\\${w.path.split('\\').pop() ?? ''}`;
          if (to === w.path) continue;
          moved.push({ from: w.path, to });
          w.path = to;
        }
      }
      return Promise.resolve({ moved, failed: [], view: structuredClone(view) });
    },
    removeWorktrees: (projectId, target) => {
      const view = worktreesByProject.get(projectId);
      if (!view) return Promise.reject(new ApiError('Project not found.', 404));
      const goes = view.worktrees.filter((w) =>
        'unused' in target ? w.unused : w.removable && target.paths.includes(w.path),
      );
      view.worktrees = view.worktrees.filter((w) => !goes.includes(w));
      return Promise.resolve({
        removed: goes.map((w) => w.path),
        failed: [],
        view: structuredClone(view),
      });
    },
    // The example data: the checks pass at once.
    getChecks: (projectId) =>
      Promise.resolve(modeByProject.has(projectId) ? structuredClone(checksState) : null),
    startChecks: () => {
      const at = new Date().toISOString();
      checksState = {
        status: 'passed',
        startedAt: at,
        finishedAt: at,
        commit: 'abc1234',
        current: null,
        results: [{ command: 'pnpm check', exitCode: 0, output: 'ok' }],
        message: null,
      };
      return Promise.resolve(structuredClone(checksState));
    },
    stopChecks: () => Promise.reject(new ApiError('No checks are running.', 409)),
    getAutoDispatch: (projectId) => {
      const auto = autoByProject.get(projectId);
      return Promise.resolve(auto ? structuredClone(auto) : null);
    },
    setAutoDispatch: (projectId, change) => {
      const auto = autoByProject.get(projectId);
      if (!auto) return Promise.reject(new ApiError('Project not found.', 404));
      if (change.agents !== undefined) auto.agents = [...new Set(change.agents)].sort();
      if (change.enabled !== undefined) auto.enabled = change.enabled;
      // The example data has nothing ready that the mock could start; it says why.
      if (auto.enabled) {
        auto.lastTick = {
          at: new Date().toISOString(),
          started: [],
          waiting: [{ taskId: 'CA-05', reason: 'its files overlap CA-04' }],
          errors: [],
        };
      }
      return Promise.resolve(structuredClone(auto));
    },
    subscribeEvents: () => () => undefined,
  };
}
