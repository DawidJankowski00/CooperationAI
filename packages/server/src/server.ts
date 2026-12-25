import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance, type FastifyReply } from 'fastify';
import { z } from 'zod';
import { detectAdapters } from '@cooperationai/adapters';
import {
  autoMergeTasks,
  checkSkillUpdate,
  closeMergedIssues,
  dismissProposal,
  ensureGitExcludes,
  installProposal,
  readProposals,
  readSkillsLock,
  removeSkill,
  searchSkills,
  updateSkill,
  type SkillSourceOptions,
  declareAgent,
  findTaskForIssue,
  importGitHubIssues,
  listGitHubIssues,
  mergeTask,
  readIssueCloseFailures,
  scopeChecklist,
  toolOf,
  SETTABLE_STATUSES,
  setWorkMode,
  WORK_MODES,
  CoopError,
  freeBytes,
  getConfigDir,
  listTaskWorktrees,
  moveTaskWorktrees,
  readDefaultWorktreesDir,
  readWorktreesSetting,
  RegistryError,
  removeTaskWorktrees,
  setDefaultWorktreesDir,
  setWorktreesDir,
  worktreesFolder,
  type Actor,
} from '@cooperationai/core';
import { NotificationService, type NotificationServiceOptions } from './notify/service.js';
import {
  ProjectStore,
  ServerActionError,
  type ProjectStoreOptions,
  type ServerProject,
} from './project-store.js';
import { ChecksRunner } from './checks/checks-runner.js';
import { AutoDispatcher } from './dispatch/index.js';
import { RunManager, updateRunsConfig, type RunManagerOptions } from './runs/index.js';
import {
  extractToken,
  generateRunToken,
  isAllowedHost,
  isAllowedOrigin,
  isMutatingMethod,
  isValidToken,
} from './security.js';
import { needsConnect, UpdateChecker } from './updates/index.js';
import { LiveEventHub } from './watcher.js';

export const DEFAULT_PORT = 4747;
export const LOOPBACK_HOST = '127.0.0.1';
const MAX_PORT_ATTEMPTS = 20;

export interface ServerOptions extends ProjectStoreOptions {
  /** Preferred port (default 4747; next free port is used if taken). Pass 0 for an ephemeral port. */
  port?: number;
  /** Per-run mutation token (random 256-bit hex when omitted). */
  token?: string;
  /** Directory with the built web app (`packages/web/dist` by default when present). */
  webDistDir?: string | null;
  /** Environment passed to `gh` CLI (defaults to `options.env ?? process.env`). */
  ghEnv?: NodeJS.ProcessEnv;
  /** Test override for the periodic issue import interval in milliseconds (only used when `autoImportMinutes > 0`). */
  issuePollIntervalMs?: number;
  /** How often auto-dispatch looks for work (default 5000 ms; 0 = only on settings changes; CA-31). */
  autoDispatchIntervalMs?: number;
  /** Options for the headless CLI agent run manager (CA-30). */
  runs?: RunManagerOptions;
  /** Clock function for deterministic tests. */
  now?: () => Date;
  /** Where skills are searched and fetched (tests point them at local fakes; CA-17). */
  skillSources?: SkillSourceOptions;
  /** Project skill folders to install into (default: those of the detected agent tools). */
  skillFolders?: readonly string[];
  /** The running version of CooperationAI; without it npm is never asked for a newer one (CA-49). */
  version?: string;
  /** Names this run in `/health`, so `coop app` knows it found the right server. */
  instanceId?: string;
  /** Stops the program, asked for on the Settings page; without it the page offers no stop. */
  onStopRequest?: () => void;
  /** Used to ask npm for the newest version (tests pass a fake). */
  updateFetch?: typeof fetch;
  /** Options for Windows toast notifications (CA-35; tests inject fake runner and fast poll). */
  notifications?: NotificationServiceOptions;
}

export interface CoopServer {
  app: FastifyInstance;
  token: string;
  store: ProjectStore;
  hub: LiveEventHub;
  runs: RunManager;
  /** Starts listening on `127.0.0.1` only and returns the bound port and URL. */
  start(): Promise<{ port: number; url: string; token: string }>;
  /** Stops watchers, closes SSE streams, and shuts down Fastify. */
  close(): Promise<void>;
}

const agentActorBody = z.object({
  agentId: z.string().min(1),
  family: z.string().min(1).optional(),
});

const helloBody = z.object({
  id: z.string().min(1).optional(),
  tool: z.string().min(1),
  family: z.string().min(1).optional(),
  model: z.string().min(1).optional(),
  session: z.string().min(1).optional(),
});

const assignBody = z.object({
  assignee: z.string().min(1).nullable(),
});

const reviewBody = z.object({
  agentId: z.string().min(1),
  family: z.string().min(1).optional(),
  verdict: z.enum(['done', 'repair', 'blocked']).optional(),
  reason: z.string().optional(),
});

const blockBody = z.object({
  reason: z.string().min(1),
});

const unblockBody = z.object({
  to: z.enum(['todo', 'in_progress', 'review', 'repair', 'done']),
});

const worktreesBody = z.object({
  /** Full path of the project's own folder for worktrees; null = the default of this computer. */
  dir: z.string().max(1000).nullable(),
  /** Also move the worktrees of open tasks there. */
  moveExisting: z.boolean().default(false),
});

const computerBody = z.strictObject({
  /** Full path of the default folder for new worktrees; null = next to each repository. */
  worktreesDir: z.string().max(1000).nullable(),
});

const updatesBody = z.strictObject({ enabled: z.boolean() });

const stopBody = z.strictObject({
  /** Stop although agents started from the page are working. */
  force: z.boolean().default(false),
});

const removeWorktreesBody = z.union([
  z.strictObject({ paths: z.array(z.string().min(1).max(1000)).min(1).max(500) }),
  z.strictObject({ unused: z.literal(true) }),
]);

const workModeBody = z.strictObject({ mode: z.enum(WORK_MODES) });

const statusBody = z.object({
  to: z.enum(SETTABLE_STATUSES),
  reason: z.string().max(500).optional(),
});

const reviewerFamilyBody = z.object({
  family: z.string().min(1).nullable(),
});

const createTaskBody = z.object({
  title: z.string().min(1),
  area: z.string().optional(),
  goal: z.string().optional(),
  estimate: z.string().optional(),
  dependsOn: z.array(z.string()).default([]),
  files: z.array(z.string()).default([]),
  scope: z.array(z.string()).default([]),
  definitionOfDone: z.array(z.string()).default([]),
});

const editTaskBody = z.object({
  title: z.string().min(1).optional(),
  area: z.string().nullable().optional(),
  estimate: z.string().nullable().optional(),
  depends_on: z.array(z.string()).optional(),
  files: z.array(z.string()).optional(),
  body: z.string().optional(),
});

const inboxIdsBody = z.object({
  ids: z.array(z.string().min(1)).min(1),
});

const approvalBody = z
  .object({
    requireApproval: z.boolean().optional(),
    requireApprovalForFirstPlan: z.boolean().optional(),
  })
  .refine((b) => b.requireApproval !== undefined || b.requireApprovalForFirstPlan !== undefined, {
    message: 'Say requireApproval or requireApprovalForFirstPlan.',
  });

const skillRef = z.object({
  source: z.string().regex(/^[A-Za-z0-9][\w.-]{0,99}\/[A-Za-z0-9][\w.-]{0,99}$/),
  name: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,63}$/i),
});

const skillSearchBody = z.object({ need: z.string().trim().min(2).max(200).optional() });

const importIssuesBody = z.object({
  label: z.string().min(1).optional(),
  issueNumber: z.number().int().positive().optional(),
});

const startRunBody = z.object({
  taskId: z.string().min(1),
  agentId: z.string().min(1),
  family: z.string().min(1).optional(),
  role: z.enum(['author', 'reviewer', 'repair']),
  language: z.enum(['en', 'pl']).optional(),
  prompt: z.string().min(1).optional(),
});

const runsSettingsBody = z
  .object({
    maxParallel: z.number().int().min(1).max(16).optional(),
    permissionFlags: z.record(z.string(), z.array(z.string())).optional(),
  })
  .refine((b) => b.maxParallel !== undefined || b.permissionFlags !== undefined, {
    message: 'Say maxParallel or permissionFlags.',
  });

const autoDispatchBody = z
  .object({
    enabled: z.boolean().optional(),
    agents: z
      .array(z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/i))
      .max(16)
      .optional(),
  })
  .refine((b) => b.enabled !== undefined || b.agents !== undefined, {
    message: 'Say enabled or agents.',
  });

function defaultWebDistDir(): string | null {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidate = resolve(here, '../../web/dist');
  return existsSync(join(candidate, 'index.html')) ? candidate : null;
}

function resolveAgentActor(input: { agentId: string; family?: string | undefined }): Actor {
  const declared = declareAgent({
    id: input.agentId,
    tool: toolOf(input.agentId),
    session: 'http',
    ...(input.family ? { family: input.family } : {}),
  });
  if (!declared.ok) throw new ServerActionError(400, declared.reason);
  return { kind: 'agent', id: declared.agent.id, family: declared.agent.family };
}

function parseBody<T>(schema: z.ZodType<T>, raw: unknown): T {
  const result = schema.safeParse(raw);
  if (!result.success) {
    const details = result.error.issues
      .map((i) => `${i.path.join('.') || 'body'}: ${i.message}`)
      .join('; ');
    throw new ServerActionError(400, details);
  }
  return result.data;
}

/** Creates the local CooperationAI Fastify server (REST API, SSE watcher, static web app, security). */
export function createServer(options: ServerOptions = {}): CoopServer {
  const token = options.token ?? generateRunToken();
  const preferredPort = options.port ?? DEFAULT_PORT;
  const now = options.now ?? (() => new Date());
  const store = new ProjectStore(options);
  const hub = new LiveEventHub();
  const runs = new RunManager(hub, {
    ...(options.runs ?? {}),
    ...(options.now && !options.runs?.now ? { now: options.now } : {}),
  });
  const autoDispatch = new AutoDispatcher(store, runs, { now });
  const notifications = new NotificationService(store, hub, {
    ...(options.notifications ?? {}),
    ...(options.now && !options.notifications?.now ? { now: options.now } : {}),
  });
  const checks = new ChecksRunner({
    now,
    onChanged: (projectId) =>
      hub.emit(projectId, 'config_changed', { projectId, at: now().toISOString() }),
    onFinished: async (projectId) => {
      const project = closed ? null : await store.getProject(projectId);
      if (!project) return;
      const { merged } = await autoMergeTasks(project, { now: now() });
      if (merged.length > 0)
        hub.emit(projectId, 'task_changed', { projectId, at: now().toISOString() });
    },
  });
  const app = Fastify({ logger: false, forceCloseConnections: true });
  let boundPort: number | undefined;
  let closed = false;

  // Security guards (main plan §12): loopback Host, loopback Origin, per-run token on mutations.
  app.addHook('onRequest', async (request, reply) => {
    if (!isAllowedHost(request.headers.host, boundPort)) {
      return reply.code(403).send({ error: 'Forbidden host.' });
    }
    if (!isAllowedOrigin(request.headers.origin, boundPort)) {
      return reply.code(403).send({ error: 'Forbidden origin.' });
    }
    if (isMutatingMethod(request.method)) {
      const candidate = extractToken(request.headers);
      if (!isValidToken(candidate, token)) {
        return reply.code(401).send({ error: 'Missing or invalid server token.' });
      }
    }
  });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof ServerActionError) {
      return reply.code(error.statusCode).send({ error: error.message });
    }
    const status =
      typeof (error as { statusCode?: unknown }).statusCode === 'number'
        ? (error as { statusCode: number }).statusCode
        : 500;
    const message = error instanceof Error ? error.message : String(error);
    return reply.code(status).send({ error: message });
  });

  const requireProject = async (id: string, reply: FastifyReply): Promise<ServerProject | null> => {
    const project = await store.getProject(id);
    if (!project) {
      await reply.code(404).send({ error: `Project "${id}" was not found.` });
      return null;
    }
    return project;
  };

  app.get('/api/v1/health', async () => ({
    ok: true,
    ...(options.instanceId ? { id: options.instanceId } : {}),
  }));

  // The program itself (CA-49): its version, a newer one, stopping it.
  const updates = new UpdateChecker({
    version: options.version ?? null,
    configDir: getConfigDir(store.registryOptions),
    now,
    ...(options.updateFetch ? { fetch: options.updateFetch } : {}),
  });
  const connectedProjects = async () => {
    const all = await Promise.all((await store.listProjects()).map((p) => store.getProject(p.id)));
    return all.filter((p) => p !== null);
  };
  const activeRuns = (projects: ServerProject[]) =>
    projects.flatMap((p) => runs.listRuns(p)).filter((r) => r.status === 'running').length;
  const appInfo = async () => {
    const projects = await connectedProjects();
    return {
      version: options.version ?? null,
      canStop: options.onStopRequest !== undefined,
      activeRuns: activeRuns(projects),
      updates: await updates.status(),
      outdatedProjects: projects
        .filter((p) => needsConnect(p.root))
        .map(({ id, name, root }) => ({ id, name, path: root })),
    };
  };
  app.get('/api/v1/app', () => appInfo());
  app.put('/api/v1/settings/updates', async (request) => {
    await updates.setEnabled(parseBody(updatesBody, request.body).enabled);
    return appInfo();
  });
  app.post('/api/v1/app/stop', async (request, reply) => {
    const { force } = parseBody(stopBody, request.body ?? {});
    const stop = options.onStopRequest;
    if (!stop) throw new ServerActionError(409, 'This server cannot be stopped from the page.');
    const active = activeRuns(await connectedProjects());
    if (active > 0 && !force)
      throw new ServerActionError(409, `Agents started from the page are working: ${active}.`);
    // The answer has to leave before the server closes its connections.
    reply.raw.once('finish', () => setImmediate(stop));
    return { stopping: true };
  });

  app.get('/api/v1/projects', async () => store.listProjects());

  app.get<{ Params: { id: string } }>('/api/v1/projects/:id/about', async (request, reply) => {
    const project = await requireProject(request.params.id, reply);
    if (!project) return;
    return store.getAbout(store.loadState(project), now());
  });

  app.get<{ Params: { id: string } }>('/api/v1/projects/:id/board', async (request, reply) => {
    const project = await requireProject(request.params.id, reply);
    if (!project) return;
    const state = store.loadState(project);
    const bodyById = new Map(state.tasks.map((t) => [t.task.id, t.body]));
    const tasks = state.graph.uniqueTasks().map((t) => ({
      id: t.id,
      title: t.title,
      area: t.area,
      kind: t.kind,
      parent: t.parent,
      status: t.status,
      state: state.graph.state(t.id),
      assignee: t.assignee,
      author: t.author,
      author_family: t.author_family,
      reviewer: t.reviewer,
      reviewer_family: t.reviewer_family,
      estimate: t.estimate,
      round: t.round,
      merged: t.merged,
      waits: state.graph.waits(t.id),
      checklist: scopeChecklist(bodyById.get(t.id) ?? ''),
    }));
    return {
      tasks,
      problems: state.problems,
      graphProblems: state.graph.problems,
      ready: state.graph.ready().map((t) => t.id),
      queue: state.graph.queue().map((step) => step.map((t) => t.id)),
      criticalPath: state.graph.criticalPath(),
      questions: state.questions,
    };
  });

  app.get<{ Params: { id: string } }>('/api/v1/projects/:id/progress', async (request, reply) => {
    const project = await requireProject(request.params.id, reply);
    if (!project) return;
    return {
      ...store.loadState(project).progress,
      notes: store.readNotes(project),
      issueFailures: readIssueCloseFailures(project.root),
    };
  });

  app.get<{ Params: { id: string } }>('/api/v1/projects/:id/tasks', async (request, reply) => {
    const project = await requireProject(request.params.id, reply);
    if (!project) return;
    const state = store.loadState(project);
    return {
      tasks: state.tasks.map((t) => ({
        ...t.task,
        state: state.graph.state(t.task.id),
        waits: state.graph.waits(t.task.id),
      })),
      problems: state.problems,
    };
  });

  app.get<{ Params: { id: string; taskId: string } }>(
    '/api/v1/projects/:id/tasks/:taskId',
    async (request, reply) => {
      const project = await requireProject(request.params.id, reply);
      if (!project) return;
      const detail = await store.getTaskDetail(store.loadState(project), request.params.taskId);
      if (!detail)
        return reply.code(404).send({ error: `Task "${request.params.taskId}" not found.` });
      return detail;
    },
  );

  app.get<{ Params: { id: string } }>('/api/v1/projects/:id/agents', async (request, reply) => {
    const project = await requireProject(request.params.id, reply);
    if (!project) return;
    return { agents: store.getAgents(store.loadState(project), now()) };
  });

  app.post<{ Params: { id: string } }>(
    '/api/v1/projects/:id/agents/hello',
    async (request, reply) => {
      const project = await requireProject(request.params.id, reply);
      if (!project) return;
      const body = parseBody(helloBody, request.body);
      const agent = store.recordHello(
        project.id,
        {
          tool: body.tool,
          ...(body.id ? { id: body.id } : {}),
          ...(body.family ? { family: body.family } : {}),
          ...(body.model ? { model: body.model } : {}),
          ...(body.session ? { session: body.session } : {}),
        },
        now(),
      );
      hub.emit(project.id, 'agent_changed', {
        projectId: project.id,
        agentId: agent.id,
        at: now().toISOString(),
      });
      return { agent };
    },
  );

  // Server-sent events stream for live updates (file watcher + REST mutations).
  app.get<{ Params: { id: string } }>('/api/v1/projects/:id/events', async (request, reply) => {
    const project = await requireProject(request.params.id, reply);
    if (!project) return;
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
    });
    res.write(': connected\n\n');
    const unsubscribe = hub.subscribe(
      project.id,
      { coopDir: project.coopDir, tasksDir: project.tasksDir },
      res,
    );
    request.raw.on('close', unsubscribe);
  });

  // Action routes (all protected by the per-run token hook).
  app.post<{ Params: { id: string; taskId: string } }>(
    '/api/v1/projects/:id/tasks/:taskId/assign',
    async (request, reply) => {
      const project = await requireProject(request.params.id, reply);
      if (!project) return;
      const body = parseBody(assignBody, request.body);
      const result = await store.assignTask(project, request.params.taskId, body.assignee, now());
      hub.emit(project.id, 'task_changed', {
        projectId: project.id,
        taskId: result.id,
        at: now().toISOString(),
      });
      return result;
    },
  );

  app.get<{ Params: { id: string } }>('/api/v1/projects/:id/inbox', async (request, reply) => {
    const project = await requireProject(request.params.id, reply);
    if (!project) return;
    return store.inbox(project);
  });

  for (const type of ['accept', 'reject', 'seen'] as const) {
    app.post<{ Params: { id: string } }>(
      `/api/v1/projects/:id/inbox/${type}`,
      async (request, reply) => {
        const project = await requireProject(request.params.id, reply);
        if (!project) return;
        const body = parseBody(inboxIdsBody, request.body);
        const result = await store.inboxAction(project, { type, ids: body.ids }, now());
        if (type !== 'seen' || (result.ids ?? []).length > 0)
          hub.emit(project.id, 'task_changed', { projectId: project.id, at: now().toISOString() });
        return result;
      },
    );
  }

  // Worktrees (CA-45): where they go on this machine (kept in the machine registry), the list,
  // moving them to the chosen folder and removing the ones no longer needed.
  const manageOptions = async (project: ServerProject) => {
    const { own, machine } = await readWorktreesSetting(project.root, store.registryOptions);
    return {
      ownDir: own,
      worktreesDir: own ?? machine,
      machineDir: machine,
      busyPaths: runs
        .listRuns(project)
        .filter((r) => r.status === 'running')
        .map((r) => r.cwd),
      now: now(),
    };
  };
  const worktreesView = async (project: ServerProject) => {
    const options = await manageOptions(project);
    const folder = worktreesFolder(project.root, options.worktreesDir);
    const defaultFolder = worktreesFolder(project.root, options.machineDir);
    const [free, defaultFree, worktrees] = await Promise.all([
      freeBytes(folder),
      freeBytes(defaultFolder),
      listTaskWorktrees(project, options),
    ]);
    return {
      dir: options.ownDir,
      folder,
      freeBytes: free,
      defaultFolder,
      defaultFreeBytes: defaultFree,
      worktrees,
    };
  };
  /** One move or removal at a time per project: both walk the same folders. */
  const worktreeJobs = new Set<string>();
  const worktreeJob = async <T>(projectId: string, job: () => Promise<T>): Promise<T> => {
    if (worktreeJobs.has(projectId))
      throw new ServerActionError(409, 'Worktrees are being moved or removed now; wait a moment.');
    worktreeJobs.add(projectId);
    try {
      return await job();
    } finally {
      worktreeJobs.delete(projectId);
    }
  };

  // Settings of this computer, for every project (CA-47).
  const computerSettings = async () => {
    const dir = await readDefaultWorktreesDir(store.registryOptions);
    return { worktreesDir: dir, freeBytes: dir === null ? null : await freeBytes(dir) };
  };
  app.get('/api/v1/settings/computer', () => computerSettings());
  app.put('/api/v1/settings/computer', async (request) => {
    const body = parseBody(computerBody, request.body);
    try {
      await setDefaultWorktreesDir(body.worktreesDir, store.registryOptions);
    } catch (error) {
      if (error instanceof RegistryError) throw new ServerActionError(409, error.message);
      throw error;
    }
    for (const { id } of await store.listProjects()) {
      hub.emit(id, 'config_changed', { projectId: id, at: now().toISOString() });
    }
    return computerSettings();
  });

  app.get<{ Params: { id: string } }>('/api/v1/projects/:id/worktrees', async (request, reply) => {
    const project = await requireProject(request.params.id, reply);
    if (!project) return;
    return worktreesView(project);
  });

  app.put<{ Params: { id: string } }>(
    '/api/v1/projects/:id/settings/worktrees',
    async (request, reply) => {
      const project = await requireProject(request.params.id, reply);
      if (!project) return;
      const body = parseBody(worktreesBody, request.body);
      const move = await worktreeJob(project.id, async () => {
        try {
          await setWorktreesDir(project.root, body.dir, store.registryOptions);
        } catch (error) {
          if (error instanceof RegistryError) throw new ServerActionError(409, error.message);
          throw error;
        }
        return body.moveExisting
          ? moveTaskWorktrees(project, await manageOptions(project))
          : { moved: [], failed: [] };
      });
      hub.emit(project.id, 'config_changed', { projectId: project.id, at: now().toISOString() });
      return { ...move, view: await worktreesView(project) };
    },
  );

  app.post<{ Params: { id: string } }>(
    '/api/v1/projects/:id/worktrees/remove',
    async (request, reply) => {
      const project = await requireProject(request.params.id, reply);
      if (!project) return;
      const body = parseBody(removeWorktreesBody, request.body);
      const result = await worktreeJob(project.id, async () =>
        removeTaskWorktrees(
          project,
          'paths' in body ? { paths: body.paths } : 'unused',
          await manageOptions(project),
        ),
      );
      hub.emit(project.id, 'config_changed', { projectId: project.id, at: now().toISOString() });
      return { ...result, view: await worktreesView(project) };
    },
  );

  // How strict the work is (CA-46); read with `about`.
  app.put<{ Params: { id: string } }>(
    '/api/v1/projects/:id/settings/work-mode',
    async (request, reply) => {
      const project = await requireProject(request.params.id, reply);
      if (!project) return;
      const body = parseBody(workModeBody, request.body);
      let mode;
      try {
        mode = await setWorkMode(project.root, body.mode);
      } catch (error) {
        if (error instanceof CoopError) throw new ServerActionError(409, error.message);
        throw error;
      }
      hub.emit(project.id, 'config_changed', { projectId: project.id, at: now().toISOString() });
      return { mode };
    },
  );

  // The project's checks on demand (CA-48).
  app.get<{ Params: { id: string } }>('/api/v1/projects/:id/checks', async (request, reply) => {
    const project = await requireProject(request.params.id, reply);
    return project ? checks.state(project.id) : undefined;
  });

  app.post<{ Params: { id: string } }>('/api/v1/projects/:id/checks', async (request, reply) => {
    const project = await requireProject(request.params.id, reply);
    return project ? reply.code(202).send(checks.start(project)) : undefined;
  });

  app.post<{ Params: { id: string } }>(
    '/api/v1/projects/:id/checks/stop',
    async (request, reply) => {
      const project = await requireProject(request.params.id, reply);
      return project ? checks.stop(project.id) : undefined;
    },
  );

  app.put<{ Params: { id: string } }>(
    '/api/v1/projects/:id/settings/agent-tasks',
    async (request, reply) => {
      const project = await requireProject(request.params.id, reply);
      if (!project) return;
      const body = parseBody(approvalBody, request.body);
      const result = await store.inboxAction(
        project,
        {
          type: 'approval',
          change: {
            ...(body.requireApproval !== undefined
              ? { requireApproval: body.requireApproval }
              : {}),
            ...(body.requireApprovalForFirstPlan !== undefined
              ? { requireApprovalForFirstPlan: body.requireApprovalForFirstPlan }
              : {}),
          },
        },
        now(),
      );
      hub.emit(project.id, 'config_changed', { projectId: project.id, at: now().toISOString() });
      return result;
    },
  );

  app.put<{ Params: { id: string } }>(
    '/api/v1/projects/:id/settings/runs',
    async (request, reply) => {
      const project = await requireProject(request.params.id, reply);
      if (!project) return;
      const body = parseBody(runsSettingsBody, request.body);
      const updated = await updateRunsConfig(project.root, {
        ...(body.maxParallel !== undefined ? { maxParallel: body.maxParallel } : {}),
        ...(body.permissionFlags !== undefined ? { permissionFlags: body.permissionFlags } : {}),
      });
      hub.emit(project.id, 'config_changed', { projectId: project.id, at: now().toISOString() });
      return { runs: updated };
    },
  );

  // Auto-dispatch (CA-31): status, and on/off (pause / resume) with its agents.
  app.get<{ Params: { id: string } }>(
    '/api/v1/projects/:id/auto-dispatch',
    async (request, reply) => {
      const project = await requireProject(request.params.id, reply);
      if (!project) return;
      return autoDispatch.status(project);
    },
  );

  app.put<{ Params: { id: string } }>(
    '/api/v1/projects/:id/settings/auto-dispatch',
    async (request, reply) => {
      const project = await requireProject(request.params.id, reply);
      if (!project) return;
      const body = parseBody(autoDispatchBody, request.body);
      await updateRunsConfig(project.root, {
        auto: {
          ...(body.enabled !== undefined ? { enabled: body.enabled } : {}),
          ...(body.agents !== undefined ? { agents: body.agents } : {}),
        },
      });
      hub.emit(project.id, 'config_changed', { projectId: project.id, at: now().toISOString() });
      const fresh = (await store.getProject(project.id)) ?? project;
      // Resuming looks for work at once instead of waiting for the next round.
      if (fresh.config.runs.auto.enabled) await autoDispatch.tick(fresh);
      return autoDispatch.status(fresh);
    },
  );

  app.get<{ Params: { id: string }; Querystring: { taskId?: string } }>(
    '/api/v1/projects/:id/runs',
    async (request, reply) => {
      const project = await requireProject(request.params.id, reply);
      if (!project) return;
      return {
        runs: runs.listRuns(project, request.query.taskId),
        config: project.config.runs,
      };
    },
  );

  // Run history and metrics per agent and per task (CA-32).
  app.get<{ Params: { id: string } }>(
    '/api/v1/projects/:id/runs/history',
    async (request, reply) => {
      const project = await requireProject(request.params.id, reply);
      if (!project) return;
      const state = store.loadState(project);
      const tasks = state.tasks.map((t) => ({
        id: t.task.id,
        title: t.task.title,
        round: t.task.round,
      }));
      return runs.history(project, tasks, now());
    },
  );

  app.get<{ Params: { id: string; runId: string } }>(
    '/api/v1/projects/:id/runs/:runId/log',
    async (request, reply) => {
      const project = await requireProject(request.params.id, reply);
      if (!project) return;
      return runs.readRunLog(project, request.params.runId);
    },
  );

  app.post<{ Params: { id: string } }>('/api/v1/projects/:id/runs', async (request, reply) => {
    const project = await requireProject(request.params.id, reply);
    if (!project) return;
    const body = parseBody(startRunBody, request.body);
    const state = store.loadState(project);
    const wanted = body.taskId.trim().toUpperCase();
    const found = state.tasks.find((t) => t.task.id === wanted);
    if (!found) {
      throw new ServerActionError(404, `Task "${body.taskId}" not found.`);
    }
    const record = await runs.startRun(project, found.task, {
      taskId: found.task.id,
      agentId: body.agentId,
      role: body.role,
      ...(body.family ? { family: body.family } : {}),
      ...(body.language ? { language: body.language } : {}),
      ...(body.prompt ? { prompt: body.prompt } : {}),
    });
    return reply.code(201).send(record);
  });

  app.post<{ Params: { id: string; runId: string } }>(
    '/api/v1/projects/:id/runs/:runId/stop',
    async (request, reply) => {
      const project = await requireProject(request.params.id, reply);
      if (!project) return;
      return runs.stopRun(project, request.params.runId);
    },
  );

  app.post<{ Params: { id: string; taskId: string } }>(
    '/api/v1/projects/:id/tasks/:taskId/accept',
    async (request, reply) => {
      const project = await requireProject(request.params.id, reply);
      if (!project) return;
      const result = await store.performAction(
        project,
        request.params.taskId,
        { type: 'accept' },
        { kind: 'owner' },
        now(),
      );
      hub.emit(project.id, 'task_changed', {
        projectId: project.id,
        taskId: result.id,
        at: now().toISOString(),
      });
      return result;
    },
  );

  app.post<{ Params: { id: string; taskId: string } }>(
    '/api/v1/projects/:id/tasks/:taskId/take',
    async (request, reply) => {
      const project = await requireProject(request.params.id, reply);
      if (!project) return;
      const body = parseBody(agentActorBody, request.body);
      const actor = resolveAgentActor(body);
      const result = await store.performAction(
        project,
        request.params.taskId,
        { type: 'take' },
        actor,
        now(),
      );
      hub.emit(project.id, 'task_changed', {
        projectId: project.id,
        taskId: result.id,
        at: now().toISOString(),
      });
      hub.emit(project.id, 'agent_changed', {
        projectId: project.id,
        agentId: body.agentId,
        at: now().toISOString(),
      });
      return result;
    },
  );

  app.post<{ Params: { id: string; taskId: string } }>(
    '/api/v1/projects/:id/tasks/:taskId/submit',
    async (request, reply) => {
      const project = await requireProject(request.params.id, reply);
      if (!project) return;
      const body = parseBody(agentActorBody, request.body);
      const actor = resolveAgentActor(body);
      const result = await store.performAction(
        project,
        request.params.taskId,
        { type: 'submit' },
        actor,
        now(),
      );
      hub.emit(project.id, 'task_changed', {
        projectId: project.id,
        taskId: result.id,
        at: now().toISOString(),
      });
      return { ...result, autoMerge: await autoMergeTasks(project, { now: now() }) };
    },
  );

  app.post<{ Params: { id: string; taskId: string } }>(
    '/api/v1/projects/:id/tasks/:taskId/review',
    async (request, reply) => {
      const project = await requireProject(request.params.id, reply);
      if (!project) return;
      const body = parseBody(reviewBody, request.body);
      const actor = resolveAgentActor(body);
      const action = body.verdict
        ? body.reason
          ? { type: 'review' as const, verdict: body.verdict, reason: body.reason }
          : { type: 'review' as const, verdict: body.verdict }
        : { type: 'take_review' as const };
      const result = await store.performAction(
        project,
        request.params.taskId,
        action,
        actor,
        now(),
      );
      hub.emit(project.id, 'task_changed', {
        projectId: project.id,
        taskId: result.id,
        at: now().toISOString(),
      });
      hub.emit(project.id, 'agent_changed', {
        projectId: project.id,
        agentId: body.agentId,
        at: now().toISOString(),
      });
      return result;
    },
  );

  app.post<{ Params: { id: string; taskId: string } }>(
    '/api/v1/projects/:id/tasks/:taskId/repair',
    async (request, reply) => {
      const project = await requireProject(request.params.id, reply);
      if (!project) return;
      const body = parseBody(agentActorBody, request.body);
      const actor = resolveAgentActor(body);
      const result = await store.performAction(
        project,
        request.params.taskId,
        { type: 'repair_done' },
        actor,
        now(),
      );
      hub.emit(project.id, 'task_changed', {
        projectId: project.id,
        taskId: result.id,
        at: now().toISOString(),
      });
      return { ...result, autoMerge: await autoMergeTasks(project, { now: now() }) };
    },
  );

  app.post<{ Params: { id: string; taskId: string } }>(
    '/api/v1/projects/:id/tasks/:taskId/release',
    async (request, reply) => {
      const project = await requireProject(request.params.id, reply);
      if (!project) return;
      const result = await store.performAction(
        project,
        request.params.taskId,
        { type: 'release' },
        { kind: 'owner' },
        now(),
      );
      hub.emit(project.id, 'task_changed', {
        projectId: project.id,
        taskId: result.id,
        at: now().toISOString(),
      });
      hub.emit(project.id, 'agent_changed', {
        projectId: project.id,
        at: now().toISOString(),
      });
      return result;
    },
  );

  app.post<{ Params: { id: string; taskId: string } }>(
    '/api/v1/projects/:id/tasks/:taskId/block',
    async (request, reply) => {
      const project = await requireProject(request.params.id, reply);
      if (!project) return;
      const body = parseBody(blockBody, request.body);
      const result = await store.performAction(
        project,
        request.params.taskId,
        { type: 'block', reason: body.reason },
        { kind: 'owner' },
        now(),
      );
      hub.emit(project.id, 'task_changed', {
        projectId: project.id,
        taskId: result.id,
        at: now().toISOString(),
      });
      return result;
    },
  );

  // The owner sets a status directly (CA-44); the core rules still apply.
  app.post<{ Params: { id: string; taskId: string } }>(
    '/api/v1/projects/:id/tasks/:taskId/status',
    async (request, reply) => {
      const project = await requireProject(request.params.id, reply);
      if (!project) return;
      const body = parseBody(statusBody, request.body);
      const result = await store.performAction(
        project,
        request.params.taskId,
        {
          type: 'set_status',
          to: body.to,
          ...(body.reason?.trim() ? { reason: body.reason.trim() } : {}),
        },
        { kind: 'owner' },
        now(),
      );
      hub.emit(project.id, 'task_changed', {
        projectId: project.id,
        taskId: result.id,
        at: now().toISOString(),
      });
      return result;
    },
  );

  app.post<{ Params: { id: string; taskId: string } }>(
    '/api/v1/projects/:id/tasks/:taskId/unblock',
    async (request, reply) => {
      const project = await requireProject(request.params.id, reply);
      if (!project) return;
      const body = parseBody(unblockBody, request.body);
      const result = await store.performAction(
        project,
        request.params.taskId,
        { type: 'unblock', to: body.to },
        { kind: 'owner' },
        now(),
      );
      hub.emit(project.id, 'task_changed', {
        projectId: project.id,
        taskId: result.id,
        at: now().toISOString(),
      });
      return result;
    },
  );

  app.post<{ Params: { id: string; taskId: string } }>(
    '/api/v1/projects/:id/tasks/:taskId/merge',
    async (request, reply) => {
      const project = await requireProject(request.params.id, reply);
      if (!project) return;
      const result = await mergeTask(project, request.params.taskId, { now: now() });
      if (!result.ok) {
        const status = result.kind === 'not_found' ? 404 : 409;
        return reply.code(status).send({
          error: result.message,
          kind: result.kind,
          ...(result.failedCheck ? { failedCheck: result.failedCheck } : {}),
          ...(result.exitCode !== undefined ? { exitCode: result.exitCode } : {}),
          ...(result.output ? { output: result.output } : {}),
        });
      }
      // The task's GitHub issue gets the merge comment and is closed (CA-19); a failure never
      // undoes the merge — it shows under "your move" and is retried on the next run.
      let issues: { closed: number[]; failed: { issue: number; reason: string }[] } = {
        closed: [],
        failed: [],
      };
      try {
        const synced = await closeMergedIssues(project, {
          env: options.ghEnv ?? process.env,
          now: now(),
        });
        issues = {
          closed: synced.closed.map((c) => c.issue),
          failed: synced.failed.map((f) => ({ issue: f.issue, reason: f.reason })),
        };
      } catch (error) {
        issues.failed.push({
          issue: 0,
          reason: error instanceof Error ? error.message : String(error),
        });
      }
      hub.emit(project.id, 'task_changed', {
        projectId: project.id,
        taskId: result.id,
        at: now().toISOString(),
      });
      return { ...result, issues };
    },
  );

  app.post<{ Params: { id: string; taskId: string } }>(
    '/api/v1/projects/:id/tasks/:taskId/reviewer-family',
    async (request, reply) => {
      const project = await requireProject(request.params.id, reply);
      if (!project) return;
      const body = parseBody(reviewerFamilyBody, request.body);
      const result = await store.reserveReviewerFamily(
        project,
        request.params.taskId,
        body.family,
        now(),
      );
      hub.emit(project.id, 'task_changed', {
        projectId: project.id,
        taskId: result.id,
        at: now().toISOString(),
      });
      return result;
    },
  );

  app.post<{ Params: { id: string } }>('/api/v1/projects/:id/tasks', async (request, reply) => {
    const project = await requireProject(request.params.id, reply);
    if (!project) return;
    const body = parseBody(createTaskBody, request.body);
    const result = await store.createTaskByHand(
      project,
      {
        title: body.title,
        dependsOn: body.dependsOn,
        files: body.files,
        scope: body.scope,
        definitionOfDone: body.definitionOfDone,
        ...(body.area ? { area: body.area } : {}),
        ...(body.goal ? { goal: body.goal } : {}),
        ...(body.estimate ? { estimate: body.estimate } : {}),
      },
      now(),
    );
    hub.emit(project.id, 'task_changed', {
      projectId: project.id,
      taskId: result.id,
      at: now().toISOString(),
    });
    return reply.code(201).send(result);
  });

  app.patch<{ Params: { id: string; taskId: string } }>(
    '/api/v1/projects/:id/tasks/:taskId',
    async (request, reply) => {
      const project = await requireProject(request.params.id, reply);
      if (!project) return;
      const body = parseBody(editTaskBody, request.body);
      const result = await store.editTaskByHand(
        project,
        request.params.taskId,
        {
          ...(body.title !== undefined ? { title: body.title } : {}),
          ...(body.area !== undefined ? { area: body.area } : {}),
          ...(body.estimate !== undefined ? { estimate: body.estimate } : {}),
          ...(body.depends_on !== undefined ? { depends_on: body.depends_on } : {}),
          ...(body.files !== undefined ? { files: body.files } : {}),
          ...(body.body !== undefined ? { body: body.body } : {}),
        },
        now(),
      );
      hub.emit(project.id, 'task_changed', {
        projectId: project.id,
        taskId: result.id,
        at: now().toISOString(),
      });
      return result;
    },
  );

  const ghEnv = options.ghEnv ?? process.env;
  const issueTimers: ReturnType<typeof setInterval>[] = [];
  const inFlightImports = new Set<Promise<void>>();

  app.get<{ Params: { id: string }; Querystring: { label?: string } }>(
    '/api/v1/projects/:id/issues',
    async (request, reply) => {
      const project = await requireProject(request.params.id, reply);
      if (!project) return;
      const label = request.query.label?.trim() || project.config.issues.label;
      const listed = await listGitHubIssues(project.root, { label, env: ghEnv });
      if (!listed.ok && listed.kind === 'invalid_label') {
        return reply.code(400).send({ error: listed.reason });
      }
      const state = store.loadState(project);
      const issues = listed.ok
        ? listed.issues.map((issue) => {
            const linked = findTaskForIssue(state.tasks, issue.number);
            return {
              ...issue,
              taskId: linked?.id ?? null,
              taskStatus: linked?.status ?? null,
            };
          })
        : [];
      return {
        label,
        autoImportMinutes: project.config.issues.autoImportMinutes,
        issues,
        ...(listed.ok ? {} : { error: listed.reason, errorKind: listed.kind }),
      };
    },
  );

  app.post<{ Params: { id: string } }>(
    '/api/v1/projects/:id/issues/import',
    async (request, reply) => {
      const project = await requireProject(request.params.id, reply);
      if (!project) return;
      const body = parseBody(importIssuesBody, request.body ?? {});
      const label = body.label?.trim() || project.config.issues.label;
      const listed = await listGitHubIssues(project.root, { label, env: ghEnv });
      if (!listed.ok) {
        throw new ServerActionError(listed.kind === 'invalid_label' ? 400 : 502, listed.reason);
      }
      const targets =
        body.issueNumber !== undefined
          ? listed.issues.filter((i) => i.number === body.issueNumber)
          : listed.issues;
      if (body.issueNumber !== undefined && targets.length === 0) {
        throw new ServerActionError(
          404,
          `Issue #${body.issueNumber} with label "${label}" was not found.`,
        );
      }
      const results = await importGitHubIssues(project, targets, now());
      const importedCount = results.filter((r) => r.created).length;
      if (importedCount > 0) {
        hub.emit(project.id, 'task_changed', {
          projectId: project.id,
          at: now().toISOString(),
        });
      }
      return {
        label,
        results,
        importedCount,
        skippedCount: results.length - importedCount,
      };
    },
  );

  // Skills (main plan §10.2, CA-17): search, install, update with a diff, remove.
  const skillContext = () => {
    const detected = [...new Set(detectAdapters().map((d) => d.adapter.projectSkills))];
    return {
      ...(options.skillSources ?? {}),
      folders: options.skillFolders ?? (detected.length ? detected : ['.agents/skills']),
      now: now(),
    };
  };
  const excludeSkills = async (root: string, excludes: readonly string[]) => {
    if (excludes.length === 0) return;
    try {
      await ensureGitExcludes(root, excludes);
    } catch {
      // Not a git repository: nothing to exclude.
    }
  };
  const skillChanged = (projectId: string) =>
    hub.emit(projectId, 'config_changed', { projectId, at: now().toISOString() });

  app.get<{ Params: { id: string } }>('/api/v1/projects/:id/skills', async (request, reply) => {
    const project = await requireProject(request.params.id, reply);
    if (!project) return;
    const lock = readSkillsLock(project.root);
    return {
      installed: Object.entries(lock.skills)
        .map(([name, s]) => ({
          name,
          source: s.source,
          commit: s.commit ?? null,
          paths: s.paths,
          hasScripts: s.hasScripts === true,
          own: s.source === 'cooperationai',
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      proposals: readProposals(project.root),
      trustedSources: project.config.trustedSkillSources,
    };
  });

  app.post<{ Params: { id: string } }>(
    '/api/v1/projects/:id/skills/search',
    async (request, reply) => {
      const project = await requireProject(request.params.id, reply);
      if (!project) return;
      const body = parseBody(skillSearchBody, request.body ?? {});
      const report = await searchSkills(project, {
        ...skillContext(),
        ...(body.need ? { need: body.need } : {}),
      });
      await excludeSkills(project.root, report.excludes);
      skillChanged(project.id);
      return report;
    },
  );

  app.post<{ Params: { id: string } }>(
    '/api/v1/projects/:id/skills/install',
    async (request, reply) => {
      const project = await requireProject(request.params.id, reply);
      if (!project) return;
      const body = parseBody(skillRef, request.body);
      const result = await installProposal(project, body.source, body.name, skillContext());
      if (!result.installed) throw new ServerActionError(409, result.reason ?? 'not installed');
      await excludeSkills(project.root, result.excludes);
      skillChanged(project.id);
      return result;
    },
  );

  app.post<{ Params: { id: string } }>(
    '/api/v1/projects/:id/skills/dismiss',
    async (request, reply) => {
      const project = await requireProject(request.params.id, reply);
      if (!project) return;
      const body = parseBody(skillRef, request.body);
      const dismissed = await dismissProposal(project, body.source, body.name);
      if (dismissed) skillChanged(project.id);
      return { dismissed };
    },
  );

  app.post<{ Params: { id: string; name: string } }>(
    '/api/v1/projects/:id/skills/:name/check-update',
    async (request, reply) => {
      const project = await requireProject(request.params.id, reply);
      if (!project) return;
      const checked = checkSkillUpdate(project, request.params.name, skillContext());
      if (!checked.ok) throw new ServerActionError(409, checked.reason);
      return checked.check;
    },
  );

  app.post<{ Params: { id: string; name: string } }>(
    '/api/v1/projects/:id/skills/:name/update',
    async (request, reply) => {
      const project = await requireProject(request.params.id, reply);
      if (!project) return;
      const result = await updateSkill(project, request.params.name, skillContext());
      if (!result.updated && result.reason !== 'up to date')
        throw new ServerActionError(409, result.reason ?? 'not updated');
      skillChanged(project.id);
      return result;
    },
  );

  app.post<{ Params: { id: string; name: string } }>(
    '/api/v1/projects/:id/skills/:name/remove',
    async (request, reply) => {
      const project = await requireProject(request.params.id, reply);
      if (!project) return;
      const result = await removeSkill(project, request.params.name, now());
      if (result.removed.length === 0)
        throw new ServerActionError(
          409,
          `${request.params.name} is not a skill installed from another source`,
        );
      skillChanged(project.id);
      return result;
    },
  );

  // Issues of tasks merged by hand (or whose closing failed) are closed on the next start (CA-19).
  // It runs to the end even when the server closes meanwhile: close() waits for it, so an issue
  // is never left commented but not closed.
  const startIssueSync = () => {
    const job = (async () => {
      for (const summary of await store.listProjects()) {
        const project = await store.getProject(summary.id);
        if (!project) continue;
        try {
          const synced = await closeMergedIssues(project, { env: ghEnv, now: now() });
          if (synced.closed.length > 0 && !closed)
            hub.emit(project.id, 'task_changed', {
              projectId: project.id,
              at: now().toISOString(),
            });
        } catch {
          // A sync problem never stops the server; the next start retries.
        }
      }
    })();
    inFlightImports.add(job);
    void job.finally(() => inFlightImports.delete(job));
  };

  const startPeriodicIssueImport = async () => {
    const projects = await store.listProjects();
    for (const summary of projects) {
      const project = await store.getProject(summary.id);
      if (!project || project.config.issues.autoImportMinutes <= 0) continue;
      const intervalMs =
        options.issuePollIntervalMs ?? project.config.issues.autoImportMinutes * 60_000;
      let running = false;
      const tick = async () => {
        if (running || closed) return;
        running = true;
        const job = (async () => {
          try {
            const fresh = await store.getProject(project.id);
            if (closed || !fresh || fresh.config.issues.autoImportMinutes <= 0) return;
            const listed = await listGitHubIssues(fresh.root, {
              label: fresh.config.issues.label,
              env: ghEnv,
            });
            if (closed || !listed.ok || listed.issues.length === 0) return;
            const results = await importGitHubIssues(fresh, listed.issues, now());
            if (!closed && results.some((r) => r.created)) {
              hub.emit(fresh.id, 'task_changed', {
                projectId: fresh.id,
                at: now().toISOString(),
              });
            }
          } catch {
            // Periodic background import never crashes the server.
          } finally {
            running = false;
          }
        })();
        inFlightImports.add(job);
        try {
          await job;
        } finally {
          inFlightImports.delete(job);
        }
      };
      const timer = setInterval(() => void tick(), intervalMs);
      timer.unref?.();
      issueTimers.push(timer);
    }
  };
  // Serve the built web app when available, with SPA fallback and per-run token injected into HTML.
  const webDist = options.webDistDir === undefined ? defaultWebDistDir() : options.webDistDir;
  if (webDist && existsSync(join(webDist, 'index.html'))) {
    const rawHtml = readFileSync(join(webDist, 'index.html'), 'utf8');
    const tokenMeta = `<meta name="coop-token" content="${token}" />`;
    const indexHtml = rawHtml.includes('</head>')
      ? rawHtml.replace('</head>', `  ${tokenMeta}\n  </head>`)
      : `${tokenMeta}\n${rawHtml}`;
    const sendIndex = (_request: unknown, reply: FastifyReply) =>
      reply.type('text/html; charset=utf-8').header('cache-control', 'no-store').send(indexHtml);

    void app.register(fastifyStatic, {
      root: webDist,
      serve: false,
    });
    app.get('/', sendIndex);
    app.get('/index.html', sendIndex);
    app.setNotFoundHandler(async (request, reply) => {
      if (request.url.startsWith('/api/')) {
        return reply.code(404).send({ error: 'Not found.' });
      }
      const pathname = request.url.split('?')[0] ?? '/';
      const rel = pathname.replace(/^\/+/, '');
      if (rel && rel !== 'index.html' && !rel.includes('..') && existsSync(join(webDist, rel))) {
        return reply.sendFile(rel);
      }
      return sendIndex(request, reply);
    });
  }

  return {
    app,
    token,
    store,
    hub,
    runs,
    async start() {
      const attempts = preferredPort === 0 ? 1 : MAX_PORT_ATTEMPTS;
      for (let i = 0; i < attempts; i++) {
        const candidate = preferredPort === 0 ? 0 : preferredPort + i;
        try {
          await app.listen({ host: LOOPBACK_HOST, port: candidate });
          const address = app.server.address();
          const actualPort =
            typeof address === 'object' && address !== null ? address.port : candidate;
          boundPort = actualPort;
          await startPeriodicIssueImport();
          startIssueSync();
          autoDispatch.startTimer(options.autoDispatchIntervalMs ?? 5000);
          await notifications.start();
          return {
            port: actualPort,
            url: `http://${LOOPBACK_HOST}:${actualPort}`,
            token,
          };
        } catch (error) {
          const code = (error as NodeJS.ErrnoException).code;
          if (code === 'EADDRINUSE' && preferredPort !== 0 && i < attempts - 1) continue;
          throw error;
        }
      }
      throw new Error(`No free port found starting from ${preferredPort}.`);
    },
    async close() {
      closed = true;
      while (issueTimers.length) {
        clearInterval(issueTimers.pop());
      }
      await Promise.allSettled([...inFlightImports]);
      await autoDispatch.stop();
      await notifications.close();
      await checks.stopAll();
      await runs.stopAll();
      hub.close();
      await app.close();
    },
  };
}
