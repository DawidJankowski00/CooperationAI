import type {
  AgentCard,
  Checklist,
  CoopEvent,
  Progress,
  Task,
  TaskState,
  Waits,
  WorkMode,
} from '@cooperationai/core';
import {
  API_BASE,
  ApiError,
  type AgentTaskApprovalSettings,
  type ApiClient,
  type SkillSearchResult,
  type SkillsSnapshot,
  type SkillUpdateCheck,
  type DispatchSnapshot,
  type DispatchTask,
  type GraphData,
  type ImportIssuesResponse,
  type InboxSnapshot,
  type IssueItem,
  type IssuesSnapshot,
  type MergeTaskResponse,
  type ProgressSnapshot,
  type ProjectAbout,
  type ProjectBoard,
  type ProjectSummary,
  type RunLogResponse,
  type RunRecord,
  type AutoDispatchStatus,
  type ChecksState,
  type WorktreesView,
  type AppInfo,
  type ComputerSettings,
  type RunsConfig,
  type RunHistory,
  type RunsSnapshot,
  type TaskDetailSnapshot,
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

async function mutateJson<T>(
  method: 'POST' | 'PATCH' | 'PUT',
  path: string,
  body: unknown,
  fetcher: typeof fetch,
): Promise<T> {
  const token = readServerToken();
  const headers: Record<string, string> = {
    accept: 'application/json',
    'content-type': 'application/json',
  };
  if (token) headers['x-coop-token'] = token;
  const response = await fetcher(`${API_BASE}${path}`, {
    method,
    headers,
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    let detail = `${response.status} ${response.statusText}`;
    let output: string | undefined;
    try {
      const json = (await response.json()) as { error?: string; output?: string };
      if (json.error) detail = json.error;
      if (json.output) output = json.output;
    } catch {
      // Keep status text when body is not JSON.
    }
    throw new ApiError(detail, response.status, output);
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
        getJson<
          Progress & {
            notes?: string;
            issueFailures?: ProgressSnapshot['issueFailures'];
          }
        >(`/projects/${encoded}/progress`, fetcher),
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
        issueFailures: progress.issueFailures ?? [],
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
    async getTaskDetail(projectId, taskId): Promise<TaskDetailSnapshot | null> {
      const encoded = encodeURIComponent(projectId);
      const encodedTask = encodeURIComponent(taskId);
      const [about, detail, agentsRes] = await Promise.all([
        getJson<ProjectAbout>(`/projects/${encoded}/about`, fetcher),
        getJson<{
          task: Task;
          state: TaskState;
          waits: Waits;
          checklist: Checklist;
          events?: CoopEvent[];
          body?: string;
          untrustedContent?: string;
        }>(`/projects/${encoded}/tasks/${encodedTask}`, fetcher),
        getJson<{ agents: AgentCard[] }>(`/projects/${encoded}/agents`, fetcher),
      ]);
      if (!about || !detail || !agentsRes) return null;
      return {
        projectName: about.name,
        projectPath: about.path,
        workMode: about.workMode,
        task: detail.task,
        state: detail.state,
        waits: detail.waits,
        checklist: detail.checklist,
        events: detail.events ?? [],
        ...(detail.body !== undefined ? { body: detail.body } : {}),
        ...(detail.untrustedContent !== undefined
          ? { untrustedContent: detail.untrustedContent }
          : {}),
        agents: agentsRes.agents,
      };
    },
    async getDispatchSnapshot(projectId): Promise<DispatchSnapshot | null> {
      const encoded = encodeURIComponent(projectId);
      const [about, tasksRes, agentsRes] = await Promise.all([
        getJson<ProjectAbout>(`/projects/${encoded}/about`, fetcher),
        getJson<{ tasks: DispatchTask[] }>(`/projects/${encoded}/tasks`, fetcher),
        getJson<{ agents: AgentCard[] }>(`/projects/${encoded}/agents`, fetcher),
      ]);
      if (!about || !tasksRes || !agentsRes) return null;
      return {
        projectName: about.name,
        projectPath: about.path,
        workMode: about.workMode,
        tasks: tasksRes.tasks,
        agents: agentsRes.agents,
      };
    },
    async assignTask(projectId, taskId, assignee) {
      await mutateJson(
        'POST',
        `/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/assign`,
        { assignee },
        fetcher,
      );
    },
    async reserveReviewerFamily(projectId, taskId, family) {
      await mutateJson(
        'POST',
        `/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/reviewer-family`,
        { family },
        fetcher,
      );
    },
    async acceptTask(projectId, taskId) {
      await mutateJson(
        'POST',
        `/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/accept`,
        {},
        fetcher,
      );
    },
    async releaseTask(projectId, taskId) {
      await mutateJson(
        'POST',
        `/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/release`,
        {},
        fetcher,
      );
    },
    async blockTask(projectId, taskId, reason) {
      await mutateJson(
        'POST',
        `/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/block`,
        { reason },
        fetcher,
      );
    },
    async setTaskStatus(projectId, taskId, to, reason) {
      await mutateJson(
        'POST',
        `/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/status`,
        reason?.trim() ? { to, reason: reason.trim() } : { to },
        fetcher,
      );
    },
    async unblockTask(projectId, taskId, to) {
      await mutateJson(
        'POST',
        `/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/unblock`,
        { to },
        fetcher,
      );
    },
    createTask(projectId, payload) {
      return mutateJson<{ id: string; status: string }>(
        'POST',
        `/projects/${encodeURIComponent(projectId)}/tasks`,
        payload,
        fetcher,
      );
    },
    async editTask(projectId, taskId, patch) {
      await mutateJson(
        'PATCH',
        `/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}`,
        patch,
        fetcher,
      );
    },
    mergeTask(projectId, taskId): Promise<MergeTaskResponse> {
      return mutateJson<MergeTaskResponse>(
        'POST',
        `/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/merge`,
        {},
        fetcher,
      );
    },
    getInbox(projectId) {
      return getJson<InboxSnapshot>(`/projects/${encodeURIComponent(projectId)}/inbox`, fetcher);
    },
    async inboxAction(projectId, action, ids) {
      const result = await mutateJson<{ ids: string[] }>(
        'POST',
        `/projects/${encodeURIComponent(projectId)}/inbox/${action}`,
        { ids },
        fetcher,
      );
      return result.ids;
    },
    async setAgentTaskApproval(projectId, change) {
      const result = await mutateJson<{ agentTasks: AgentTaskApprovalSettings }>(
        'PUT',
        `/projects/${encodeURIComponent(projectId)}/settings/agent-tasks`,
        change,
        fetcher,
      );
      return result.agentTasks;
    },
    getRuns(projectId, taskId) {
      const encoded = encodeURIComponent(projectId);
      const query = taskId?.trim() ? `?taskId=${encodeURIComponent(taskId.trim())}` : '';
      return getJson<RunsSnapshot>(`/projects/${encoded}/runs${query}`, fetcher);
    },
    getRunHistory(projectId) {
      return getJson<RunHistory>(
        `/projects/${encodeURIComponent(projectId)}/runs/history`,
        fetcher,
      );
    },
    getRunLog(projectId, runId) {
      return getJson<RunLogResponse>(
        `/projects/${encodeURIComponent(projectId)}/runs/${encodeURIComponent(runId)}/log`,
        fetcher,
      );
    },
    startRun(projectId, payload) {
      return mutateJson<RunRecord>(
        'POST',
        `/projects/${encodeURIComponent(projectId)}/runs`,
        payload,
        fetcher,
      );
    },
    stopRun(projectId, runId) {
      return mutateJson<RunRecord>(
        'POST',
        `/projects/${encodeURIComponent(projectId)}/runs/${encodeURIComponent(runId)}/stop`,
        {},
        fetcher,
      );
    },
    async setRunsConfig(projectId, change) {
      const result = await mutateJson<{ runs: RunsConfig }>(
        'PUT',
        `/projects/${encodeURIComponent(projectId)}/settings/runs`,
        change,
        fetcher,
      );
      return result.runs;
    },
    getAppInfo() {
      return getJson<AppInfo>('/app', fetcher);
    },
    setUpdateCheck(enabled) {
      return mutateJson<AppInfo>('PUT', '/settings/updates', { enabled }, fetcher);
    },
    async stopApp(force) {
      await mutateJson('POST', '/app/stop', { force }, fetcher);
    },
    async getComputerSettings() {
      const settings = await getJson<ComputerSettings>('/settings/computer', fetcher);
      return settings ?? { worktreesDir: null, freeBytes: null };
    },
    setComputerSettings(change) {
      return mutateJson<ComputerSettings>('PUT', '/settings/computer', change, fetcher);
    },
    getWorktrees(projectId) {
      return getJson<WorktreesView>(
        `/projects/${encodeURIComponent(projectId)}/worktrees`,
        fetcher,
      );
    },
    setWorktreesDir(projectId, change) {
      return mutateJson(
        'PUT',
        `/projects/${encodeURIComponent(projectId)}/settings/worktrees`,
        change,
        fetcher,
      );
    },
    removeWorktrees(projectId, target) {
      return mutateJson(
        'POST',
        `/projects/${encodeURIComponent(projectId)}/worktrees/remove`,
        target,
        fetcher,
      );
    },
    async setWorkMode(projectId, mode) {
      const result = await mutateJson<{ mode: WorkMode }>(
        'PUT',
        `/projects/${encodeURIComponent(projectId)}/settings/work-mode`,
        { mode },
        fetcher,
      );
      return result.mode;
    },
    getChecks(projectId) {
      return getJson<ChecksState>(`/projects/${encodeURIComponent(projectId)}/checks`, fetcher);
    },
    startChecks(projectId) {
      return mutateJson<ChecksState>(
        'POST',
        `/projects/${encodeURIComponent(projectId)}/checks`,
        {},
        fetcher,
      );
    },
    stopChecks(projectId) {
      return mutateJson<ChecksState>(
        'POST',
        `/projects/${encodeURIComponent(projectId)}/checks/stop`,
        {},
        fetcher,
      );
    },
    getAutoDispatch(projectId) {
      return getJson<AutoDispatchStatus>(
        `/projects/${encodeURIComponent(projectId)}/auto-dispatch`,
        fetcher,
      );
    },
    setAutoDispatch(projectId, change) {
      return mutateJson<AutoDispatchStatus>(
        'PUT',
        `/projects/${encodeURIComponent(projectId)}/settings/auto-dispatch`,
        change,
        fetcher,
      );
    },
    getSkills(projectId) {
      return getJson<SkillsSnapshot>(`/projects/${encodeURIComponent(projectId)}/skills`, fetcher);
    },
    searchSkills(projectId) {
      return mutateJson<SkillSearchResult>(
        'POST',
        `/projects/${encodeURIComponent(projectId)}/skills/search`,
        {},
        fetcher,
      );
    },
    async installSkill(projectId, source, name) {
      await mutateJson(
        'POST',
        `/projects/${encodeURIComponent(projectId)}/skills/install`,
        { source, name },
        fetcher,
      );
    },
    async dismissSkill(projectId, source, name) {
      await mutateJson(
        'POST',
        `/projects/${encodeURIComponent(projectId)}/skills/dismiss`,
        { source, name },
        fetcher,
      );
    },
    checkSkillUpdate(projectId, name) {
      return mutateJson<SkillUpdateCheck>(
        'POST',
        `/projects/${encodeURIComponent(projectId)}/skills/${encodeURIComponent(name)}/check-update`,
        {},
        fetcher,
      );
    },
    async updateSkill(projectId, name) {
      await mutateJson(
        'POST',
        `/projects/${encodeURIComponent(projectId)}/skills/${encodeURIComponent(name)}/update`,
        {},
        fetcher,
      );
    },
    async removeSkill(projectId, name) {
      await mutateJson(
        'POST',
        `/projects/${encodeURIComponent(projectId)}/skills/${encodeURIComponent(name)}/remove`,
        {},
        fetcher,
      );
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
      return mutateJson<ImportIssuesResponse>(
        'POST',
        `/projects/${encoded}/issues/import`,
        options,
        fetcher,
      );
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
