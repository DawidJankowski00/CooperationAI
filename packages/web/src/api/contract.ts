import type {
  AgentCard,
  Checklist,
  CoopEvent,
  GraphProblem,
  OwnerQuestion,
  Progress,
  PromptLanguage,
  Role,
  Task,
  TaskFileProblem,
  TaskKind,
  TaskState,
  TaskStatus,
  Waits,
  WorkMode,
} from '@cooperationai/core';

/**
 * What the page reads from the local server. The server (CA-05) implements these routes with
 * the same types; core types are shared via type-only imports.
 *
 *   GET /api/v1/projects               → ProjectSummary[]
 *   GET /api/v1/projects/:id/about     → ProjectAbout
 *   GET /api/v1/projects/:id/board     → ProjectBoard
 *   GET /api/v1/projects/:id/progress  → Progress
 *   GET /api/v1/projects/:id/agents    → { agents: AgentCard[] }
 *   GET /api/v1/projects/:id/tasks     → { tasks: TaskListItem[]; problems: TaskFileProblem[] }
 *   GET /api/v1/projects/:id/events    → text/event-stream
 */
export const API_BASE = '/api/v1';

export type { WorkMode } from '@cooperationai/core';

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
  /** How strict the work is (CA-46). */
  workMode: WorkMode;
}

export interface BoardTask {
  id: string;
  title: string;
  area: string | null;
  kind: TaskKind;
  parent: string | null;
  status: TaskStatus;
  state: TaskState;
  assignee: string | null;
  author: string | null;
  author_family: string | null;
  reviewer: string | null;
  reviewer_family: string | null;
  estimate: string | null;
  round: number;
  merged: string | null;
  waits: Waits;
  checklist: Checklist;
  origin?: string;
  blocked_reason?: string | null;
}

export interface ProjectBoard {
  tasks: BoardTask[];
  problems: TaskFileProblem[];
  graphProblems: GraphProblem[];
  ready: string[];
  queue: string[][];
  criticalPath: { ids: string[]; days: number };
  questions: OwnerQuestion[];
}

export interface ProgressSnapshot {
  projectName: string;
  board: ProjectBoard;
  progress: Progress;
  agents: AgentCard[];
  notes: string;
  /** GitHub issues of merged tasks that could not be closed yet (CA-19). */
  issueFailures?: { issue: number; taskId: string; reason: string; at: string }[];
}

/** One task in the dependency graph (main plan §5.3). */
export interface GraphTask {
  id: string;
  title: string;
  kind: TaskKind;
  parent: string | null;
  state: TaskState;
  dependsOn: string[];
  estimate: string | null;
  author: string | null;
  reviewer: string | null;
  area: string | null;
}

export interface GraphData {
  projectName: string;
  tasks: GraphTask[];
  /** Ids of the critical path, first to last (unmerged tasks only). */
  criticalPath: string[];
}

export interface TaskDetailSnapshot {
  projectName: string;
  projectPath: string;
  workMode: WorkMode;
  task: Task;
  state: TaskState;
  waits: Waits;
  checklist: Checklist;
  events: CoopEvent[];
  body?: string;
  untrustedContent?: string;
  agents: AgentCard[];
}

export interface DispatchTask extends Task {
  state: TaskState;
  waits: Waits;
}

export interface DispatchSnapshot {
  projectName: string;
  projectPath: string;
  workMode: WorkMode;
  tasks: DispatchTask[];
  agents: AgentCard[];
}

export interface CreateTaskPayload {
  title: string;
  area?: string;
  goal?: string;
  estimate?: string;
  dependsOn: string[];
  files: string[];
  scope: string[];
  definitionOfDone: string[];
}

export interface EditTaskPayload {
  title?: string;
  area?: string | null;
  estimate?: string | null;
  depends_on?: string[];
  files?: string[];
  body?: string;
}

export interface MergeTaskResponse {
  id: string;
  sha: string;
  branch: string;
  worktreeRemoved: boolean;
}

export interface IssueItem {
  number: number;
  title: string;
  body: string;
  url: string;
  labels: string[];
  state: string;
  author: string | null;
  createdAt: string | null;
  taskId: string | null;
  taskStatus: TaskStatus | null;
}

export interface IssuesSnapshot {
  projectName: string;
  label: string;
  autoImportMinutes: number;
  issues: IssueItem[];
  error?: string;
  errorKind?: 'invalid_label' | 'not_installed' | 'failed';
}

export interface ImportIssuesResponse {
  label: string;
  importedCount: number;
  skippedCount: number;
  results: {
    issueNumber: number;
    taskId: string;
    status: string;
    created: boolean;
  }[];
}

/** A task created by an agent, as the owner's inbox lists it (main plan §4.5). */
export interface InboxTask {
  id: string;
  title: string;
  kind: TaskKind;
  status: TaskStatus;
  origin: string;
  parent: string | null;
  estimate: string | null;
  depends_on: string[];
  area: string | null;
}

export interface AgentTaskApprovalSettings {
  /** Every task an agent creates waits for the owner's approval. */
  requireApproval: boolean;
  /** The first plan of a project waits for approval. */
  requireApprovalForFirstPlan: boolean;
}

export interface InboxSnapshot {
  proposed: InboxTask[];
  newFromAgent: InboxTask[];
  agentTasks: AgentTaskApprovalSettings;
}

export type InboxAction = 'accept' | 'reject' | 'seen';

export type RunStatus = 'running' | 'succeeded' | 'failed' | 'stopped';

export interface RunRecord {
  id: string;
  projectId: string;
  taskId: string;
  agentId: string;
  family: string;
  role: Role;
  command: string;
  args: string[];
  cwd: string;
  pid: number | null;
  status: RunStatus;
  startedAt: string;
  finishedAt: string | null;
  exitCode: number | null;
  logFile: string;
}

export interface RunsConfig {
  maxParallel: number;
  permissionFlags: Record<string, string[]>;
}

/** A worktree of the project, or a folder left after one (CA-45). */
export interface WorktreeInfo {
  path: string;
  kind: 'worktree' | 'leftover';
  branch: string | null;
  task: { id: string; title: string; status: string; merged: boolean } | null;
  removable: boolean;
  unused: boolean;
  reason: string | null;
}

/** Where worktrees go on this machine, and the ones there are (`GET /projects/:id/worktrees`). */
export interface WorktreesView {
  /** The project's own folder; null = the default of this computer. */
  dir: string | null;
  folder: string;
  freeBytes: number | null;
  defaultFolder: string;
  defaultFreeBytes: number | null;
  worktrees: WorktreeInfo[];
}

/** The program itself (`GET /app`, CA-49). */
export interface AppInfo {
  version: string | null;
  /** The page can stop the server. */
  canStop: boolean;
  /** Agents started from the page that work now. */
  activeRuns: number;
  updates: {
    enabled: boolean;
    checkedAt: string | null;
    latest: string | null;
    newer: boolean;
  };
  /** Projects whose rules are older than this version: "coop connect" updates them. */
  outdatedProjects: { id: string; name: string; path: string }[];
}

/** Settings of this computer, for every project (`GET /settings/computer`, CA-47). */
export interface ComputerSettings {
  /** The default folder for new worktrees; null = next to each repository. */
  worktreesDir: string | null;
  freeBytes: number | null;
}

export interface WorktreeFailure {
  path: string;
  reason: string;
}

/** The project's checks run on demand (`GET /projects/:id/checks`, CA-48). */
export interface ChecksState {
  status: 'idle' | 'running' | 'passed' | 'failed' | 'stopped';
  startedAt: string | null;
  finishedAt: string | null;
  commit: string | null;
  current: string | null;
  results: { command: string; exitCode: number; output: string }[];
  message: string | null;
}

/** Auto-dispatch state (`GET /projects/:id/auto-dispatch`, CA-31). */
export interface AutoDispatchStatus {
  enabled: boolean;
  /** Adapter ids auto-dispatch may start. */
  agents: string[];
  skippedAgents: { agentId: string; reason: string }[];
  lastTick: {
    at: string;
    started: { taskId: string; agentId: string; family: string; role: Role; round: number }[];
    waiting: { taskId: string; reason: string }[];
    errors: { taskId: string; reason: string }[];
  } | null;
}

/** Tokens a run reported (only from the tools' documented JSON output; CA-32). */
export interface RunTokens {
  input: number;
  output: number;
}

export interface RunHistoryEntry extends RunRecord {
  durationMs: number | null;
  tokens: RunTokens | null;
}

export interface RunTotals {
  runs: number;
  succeeded: number;
  failed: number;
  stopped: number;
  running: number;
  totalDurationMs: number;
  averageDurationMs: number | null;
  tokens: RunTokens | null;
}

/** Run history with totals per agent and per task (`GET /projects/:id/runs/history`, CA-32). */
export interface RunHistory {
  runs: RunHistoryEntry[];
  byAgent: (RunTotals & { agentId: string })[];
  byTask: (RunTotals & { taskId: string; title: string | null; reviewRounds: number | null })[];
}

export interface RunsSnapshot {
  runs: RunRecord[];
  config: RunsConfig;
}

export interface RunLogResponse {
  id: string;
  status: RunStatus;
  output: string;
}

export interface StartRunPayload {
  taskId: string;
  agentId: string;
  family?: string;
  role: Role;
  language?: PromptLanguage;
  prompt?: string;
}

/** An installed skill (main plan §10). */
export interface InstalledSkill {
  name: string;
  source: string;
  commit: string | null;
  paths: string[];
  hasScripts: boolean;
  /** One of CooperationAI's own skills (managed by coop connect). */
  own: boolean;
}

/** A skill from a source that is not trusted, waiting for the owner. */
export interface SkillProposal {
  name: string;
  source: string;
  commit: string;
  path: string;
  description: string;
  installs: number;
  reason: string;
  preview: string;
  files: string[];
  hasScripts: boolean;
}

export interface SkillsSnapshot {
  installed: InstalledSkill[];
  proposals: SkillProposal[];
  trustedSources: string[];
}

export interface SkillSearchResult {
  terms: string[];
  installed: { name: string; source: string; commit: string }[];
  proposed: { name: string; source: string }[];
  errors: string[];
}

export interface SkillUpdateCheck {
  name: string;
  source: string;
  from: string;
  to: string;
  upToDate: boolean;
  diff: string[];
}

export interface ApiClient {
  listProjects(): Promise<ProjectSummary[]>;
  /** Null when the project is not registered. */
  getGraph(projectId: string): Promise<GraphData | null>;
  /** Null when the project is not registered. */
  getAbout(projectId: string): Promise<ProjectAbout | null>;
  /** Null when the project is not registered. */
  getProgressSnapshot(projectId: string): Promise<ProgressSnapshot | null>;
  /** Null when the project or task is not found. */
  getTaskDetail(projectId: string, taskId: string): Promise<TaskDetailSnapshot | null>;
  /** Null when the project is not registered. */
  getDispatchSnapshot(projectId: string): Promise<DispatchSnapshot | null>;
  assignTask(projectId: string, taskId: string, assignee: string | null): Promise<void>;
  reserveReviewerFamily(projectId: string, taskId: string, family: string | null): Promise<void>;
  acceptTask(projectId: string, taskId: string): Promise<void>;
  releaseTask(projectId: string, taskId: string): Promise<void>;
  blockTask(projectId: string, taskId: string, reason: string): Promise<void>;
  unblockTask(projectId: string, taskId: string, to: TaskStatus): Promise<void>;
  /** The owner sets a status directly (CA-44); the server applies the core rules. */
  setTaskStatus(projectId: string, taskId: string, to: TaskStatus, reason?: string): Promise<void>;
  createTask(
    projectId: string,
    payload: CreateTaskPayload,
  ): Promise<{ id: string; status: string }>;
  editTask(projectId: string, taskId: string, patch: EditTaskPayload): Promise<void>;
  mergeTask(projectId: string, taskId: string): Promise<MergeTaskResponse>;
  /** Null when the project is not registered. */
  getIssues(projectId: string, label?: string): Promise<IssuesSnapshot | null>;
  /** Imports one issue (when `issueNumber` is given) or all labelled issues. */
  importIssues(
    projectId: string,
    options?: { label?: string; issueNumber?: number },
  ): Promise<ImportIssuesResponse>;
  /** Null when the project is not registered. */
  getInbox(projectId: string): Promise<InboxSnapshot | null>;
  /** Accepts, rejects or marks as seen; returns the ids it changed. */
  inboxAction(projectId: string, action: InboxAction, ids: string[]): Promise<string[]>;
  setAgentTaskApproval(
    projectId: string,
    change: Partial<AgentTaskApprovalSettings>,
  ): Promise<AgentTaskApprovalSettings>;
  /** Lists recorded CLI runs and runs settings for a project (optionally filtered by task). */
  getRuns(projectId: string, taskId?: string): Promise<RunsSnapshot | null>;
  /** Run history and metrics (CA-32); null for an unknown project. */
  getRunHistory(projectId: string): Promise<RunHistory | null>;
  /** Reads the live or completed output log of a CLI run. */
  getRunLog(projectId: string, runId: string): Promise<RunLogResponse | null>;
  /** Starts a headless CLI agent run for a task. */
  startRun(projectId: string, payload: StartRunPayload): Promise<RunRecord>;
  /** Stops an active CLI agent run and its child process tree. */
  stopRun(projectId: string, runId: string): Promise<RunRecord>;
  /** Updates parallel run limit and/or per-agent permission flags in `.coop/config.json`. */
  setRunsConfig(projectId: string, change: Partial<RunsConfig>): Promise<RunsConfig>;
  /** Worktrees and their location (CA-45); null for an unknown project. */
  getWorktrees(projectId: string): Promise<WorktreesView | null>;
  getAppInfo(): Promise<AppInfo | null>;
  setUpdateCheck(enabled: boolean): Promise<AppInfo>;
  /** Stops the server; `force` also when agents started from the page are working. */
  stopApp(force: boolean): Promise<void>;
  getComputerSettings(): Promise<ComputerSettings>;
  setComputerSettings(change: { worktreesDir: string | null }): Promise<ComputerSettings>;
  /** Sets the project's own folder for worktrees; null = the default of this computer. */
  setWorktreesDir(
    projectId: string,
    change: { dir: string | null; moveExisting: boolean },
  ): Promise<{
    moved: { from: string; to: string }[];
    failed: WorktreeFailure[];
    view: WorktreesView;
  }>;
  /** Removes the given worktrees, or every unused one. */
  removeWorktrees(
    projectId: string,
    target: { paths: string[] } | { unused: true },
  ): Promise<{ removed: string[]; failed: WorktreeFailure[]; view: WorktreesView }>;
  /** Sets how strict the work is (CA-46): tests, reviews, merging. */
  setWorkMode(projectId: string, mode: WorkMode): Promise<WorkMode>;
  /** The last run of the project's checks (CA-48); null for an unknown project. */
  getChecks(projectId: string): Promise<ChecksState | null>;
  startChecks(projectId: string): Promise<ChecksState>;
  stopChecks(projectId: string): Promise<ChecksState>;
  /** Auto-dispatch state (CA-31); null for an unknown project. */
  getAutoDispatch(projectId: string): Promise<AutoDispatchStatus | null>;
  /** Turns auto-dispatch on or off (pause / resume) and sets its agents (CA-31). */
  setAutoDispatch(
    projectId: string,
    change: { enabled?: boolean; agents?: string[] },
  ): Promise<AutoDispatchStatus>;
  /** Null when the project is not registered. */
  getSkills(projectId: string): Promise<SkillsSnapshot | null>;
  searchSkills(projectId: string): Promise<SkillSearchResult>;
  installSkill(projectId: string, source: string, name: string): Promise<void>;
  dismissSkill(projectId: string, source: string, name: string): Promise<void>;
  checkSkillUpdate(projectId: string, name: string): Promise<SkillUpdateCheck>;
  updateSkill(projectId: string, name: string): Promise<void>;
  removeSkill(projectId: string, name: string): Promise<void>;
  /** Subscribes to live server-sent events for a project; returns an unsubscribe function. */
  subscribeEvents(
    projectId: string,
    onEvent: () => void,
    onStatus?: (status: 'live' | 'reconnecting') => void,
  ): () => void;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly output?: string,
  ) {
    super(message);
  }
}
