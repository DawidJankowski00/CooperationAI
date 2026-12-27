import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import {
  acceptProposals,
  actionNote,
  agentIdSchema,
  agentInbox,
  appendEvent,
  applyChanges,
  authorFamily,
  authorize,
  computeProgress,
  CoopError,
  createTasks,
  declareAgent,
  defaultProjectConfig,
  eventsLogPath,
  handInProblem,
  InvalidTaskFileError,
  listRegisteredProjects,
  markSeen,
  parseOwnerQuestions,
  parseTaskFile,
  Presence,
  readEvents,
  readProjectConfig,
  readSeen,
  rejectProposals,
  scopeChecklist,
  setAgentTaskApproval,
  sizingProblems,
  taskIdSchema,
  taskOverlap,
  TaskGraph,
  toolOf,
  updateTaskFile,
  whoIsDoingWhat,
  type Actor,
  type AgentCard,
  type AgentTaskApproval,
  type AgentIdentity,
  type CoopEvent,
  type NewTaskInput,
  type OwnerQuestion,
  type Progress,
  type ProjectConfig,
  type RegistryOptions,
  type Task,
  type TaskAction,
  type TaskChanges,
  type TaskFileProblem,
  type WorkMode,
} from '@cooperationai/core';

const TASK_FILE_NAME = /^[A-Z][A-Z0-9]*-E?\d{1,4}(-.*)?\.md$/;
const NOTES_START = '<!-- notes:start -->';
const NOTES_END = '<!-- notes:end -->';

export interface ServerProject {
  id: string;
  name: string;
  root: string;
  config: ProjectConfig;
  coopDir: string;
  tasksDir: string;
  planFile: string;
}

export interface LoadedTask {
  file: string;
  task: Task;
  body: string;
}

export interface LoadedProjectState {
  project: ServerProject;
  tasks: LoadedTask[];
  problems: TaskFileProblem[];
  questions: OwnerQuestion[];
  graph: TaskGraph;
  progress: Progress;
}

export interface ProjectSummary {
  id: string;
  name: string;
}

export interface AboutAgent extends Pick<AgentCard, 'agentId' | 'tool' | 'family' | 'model'> {
  connection: 'mcp' | 'files';
}

export interface ProjectAbout extends ProjectSummary {
  description: string | null;
  path: string;
  repository: { url: string; defaultBranch: string | null } | null;
  stack: string[];
  agents: AboutAgent[];
  /** How strict the work is (CA-46). */
  workMode: WorkMode;
}

export class ServerActionError extends Error {
  constructor(
    readonly statusCode: number,
    message: string,
  ) {
    super(message);
  }
}

export interface ProjectStoreOptions {
  registry?: RegistryOptions;
  /** Additional projects (useful for tests or single-project `coop serve`). */
  projects?: { id: string; name: string; path: string }[];
}

/** Normalizes a git remote URL to `https://` when possible; rejects unsafe schemes. */
function normalizeRepoUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed.replace(/\.git$/i, '');
  const ssh = /^git@([^:]+):(.+?)(?:\.git)?$/i.exec(trimmed);
  if (ssh) return `https://${ssh[1]}/${ssh[2]}`;
  return null;
}

function readGitRepository(root: string): { url: string; defaultBranch: string | null } | null {
  try {
    const rawUrl = execFileSync('git', ['remote', 'get-url', 'origin'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
    }).trim();
    const url = normalizeRepoUrl(rawUrl);
    if (!url) return null;
    let defaultBranch: string | null = null;
    try {
      const sym = execFileSync('git', ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'], {
        cwd: root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        windowsHide: true,
      }).trim();
      defaultBranch = sym.replace(/^origin\//, '') || null;
    } catch {
      try {
        defaultBranch =
          execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], {
            cwd: root,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
            windowsHide: true,
          }).trim() || null;
      } catch {
        defaultBranch = null;
      }
    }
    return { url, defaultBranch };
  } catch {
    return null;
  }
}

function extractDescription(root: string, planFile: string): string | null {
  for (const candidate of [planFile, join(root, 'README.md')]) {
    if (!existsSync(candidate)) continue;
    const lines = readFileSync(candidate, 'utf8').split(/\r?\n/);
    let seenHeading = false;
    const paragraph: string[] = [];
    for (const line of lines) {
      const trimmed = line.trim();
      if (!seenHeading) {
        if (trimmed.startsWith('#')) seenHeading = true;
        continue;
      }
      if (trimmed === '') {
        if (paragraph.length > 0) break;
        continue;
      }
      if (trimmed.startsWith('#')) break;
      paragraph.push(trimmed);
    }
    if (paragraph.length > 0) return paragraph.join(' ');
  }
  return null;
}

function detectBasicStack(root: string): string[] {
  const stack: string[] = [];
  const has = (rel: string) => existsSync(join(root, rel));
  if (has('package.json')) stack.push('Node.js');
  if (has('tsconfig.json') || has('tsconfig.base.json')) stack.push('TypeScript');
  if (has('pnpm-workspace.yaml')) stack.push('pnpm');
  if (has('Dockerfile')) stack.push('Docker');
  if (has('pyproject.toml') || has('requirements.txt')) stack.push('Python');
  if (has('Cargo.toml')) stack.push('Rust');
  if (has('go.mod')) stack.push('Go');
  return stack;
}

/** Loads connected projects, task state, agent presence, and executes validated mutations. */
export class ProjectStore {
  private readonly presenceByProject = new Map<string, Presence>();
  private readonly options: ProjectStoreOptions;

  constructor(options: ProjectStoreOptions = {}) {
    this.options = options;
  }

  private getPresence(projectId: string): Presence {
    let presence = this.presenceByProject.get(projectId);
    if (!presence) {
      presence = new Presence();
      this.presenceByProject.set(projectId, presence);
    }
    return presence;
  }

  /** The machine registry this store reads (tests point it at a temporary folder). */
  get registryOptions(): RegistryOptions {
    return this.options.registry ?? {};
  }

  /** Lists all connected projects (inline options + available entries from the machine registry). */
  async listProjects(): Promise<ProjectSummary[]> {
    const entries = await this.resolveAllEntries();
    return entries.map((e) => ({ id: e.id, name: e.name }));
  }

  private async resolveAllEntries(): Promise<{ id: string; name: string; path: string }[]> {
    const result: { id: string; name: string; path: string }[] = [];
    const seen = new Set<string>();
    for (const inline of this.options.projects ?? []) {
      result.push({ id: inline.id, name: inline.name, path: resolve(inline.path) });
      seen.add(inline.id);
    }
    const registered = await listRegisteredProjects(this.options.registry);
    for (const entry of registered) {
      if (entry.availability === 'missing' || seen.has(entry.id)) continue;
      result.push({ id: entry.id, name: entry.name, path: entry.path });
      seen.add(entry.id);
    }
    return result;
  }

  /** Opens a project by id; returns null when not registered or missing on disk. */
  async getProject(id: string): Promise<ServerProject | null> {
    const entries = await this.resolveAllEntries();
    const entry = entries.find((e) => e.id === id);
    if (!entry || !existsSync(entry.path)) return null;
    const parsed = await readProjectConfig(entry.path);
    const config = parsed.ok ? parsed.config : defaultProjectConfig();
    const inRoot = (rel: string) => (isAbsolute(rel) ? rel : join(entry.path, rel));
    return {
      id: entry.id,
      name: entry.name,
      root: entry.path,
      config,
      coopDir: join(entry.path, '.coop'),
      tasksDir: inRoot(config.tasksDir),
      planFile: inRoot(config.planFile),
    };
  }

  /** Reads every task file, owner questions, dependency graph, and progress for `project`. */
  loadState(project: ServerProject): LoadedProjectState {
    const tasks: LoadedTask[] = [];
    const problems: TaskFileProblem[] = [];
    const names = existsSync(project.tasksDir)
      ? readdirSync(project.tasksDir).filter((n) => TASK_FILE_NAME.test(n))
      : [];
    for (const name of names.sort()) {
      const file = join(project.tasksDir, name);
      const parsed = parseTaskFile(readFileSync(file, 'utf8'), file);
      if (parsed.ok) tasks.push({ file, task: parsed.task, body: parsed.document.body });
      else problems.push(...parsed.problems);
    }
    const questions = existsSync(project.planFile)
      ? parseOwnerQuestions(readFileSync(project.planFile, 'utf8'))
      : [];
    const answered = new Set(questions.filter((q) => q.answered).map((q) => q.id));
    const graph = new TaskGraph(
      tasks.map((t) => t.task),
      { answeredQuestions: answered },
    );
    const progress = computeProgress(graph, { areaOrder: project.config.areas });
    return { project, tasks, problems, questions, graph, progress };
  }

  /** Records an agent hello / lease renewal in memory. */
  recordHello(
    projectId: string,
    input: { id?: string; tool: string; family?: string; model?: string; session?: string },
    now: Date,
  ): AgentIdentity {
    const declared = declareAgent({
      tool: input.tool,
      session: input.session ?? `http-${Date.now()}`,
      ...(input.id ? { id: input.id } : {}),
      ...(input.family ? { family: input.family } : {}),
      ...(input.model ? { model: input.model } : {}),
    });
    if (!declared.ok) throw new ServerActionError(400, declared.reason);
    this.getPresence(projectId).hello(declared.agent, now);
    return declared.agent;
  }

  /** Reads the hand-written Notes block from `.coop/PROGRESS.md` when present. */
  readNotes(project: ServerProject): string {
    const mdPath = join(project.coopDir, 'PROGRESS.md');
    if (!existsSync(mdPath)) return '';
    const text = readFileSync(mdPath, 'utf8');
    const start = text.indexOf(NOTES_START);
    const end = text.indexOf(NOTES_END);
    return start >= 0 && end > start ? text.slice(start + NOTES_START.length, end).trim() : '';
  }

  /** Returns the "who is doing what" agent cards for a project. */
  getAgents(state: LoadedProjectState, now: Date): AgentCard[] {
    const presence = this.getPresence(state.project.id);
    return whoIsDoingWhat(state.graph.uniqueTasks(), presence, now);
  }

  /** Builds the `ProjectAbout` payload matching `packages/web/src/api/contract.ts`. */
  getAbout(state: LoadedProjectState, now: Date): ProjectAbout {
    const { project } = state;
    const presence = this.getPresence(project.id);
    const cards = whoIsDoingWhat(state.graph.uniqueTasks(), presence, now);
    const agents: AboutAgent[] = cards.map((card) => ({
      agentId: card.agentId,
      tool: card.tool,
      family: card.family,
      model: card.model,
      connection: presence.get(card.agentId) ? 'mcp' : 'files',
    }));
    return {
      id: project.id,
      name: project.name,
      description: extractDescription(project.root, project.planFile),
      path: project.root,
      repository: readGitRepository(project.root),
      stack: detectBasicStack(project.root),
      agents,
      workMode: project.config.workMode,
    };
  }

  /** Returns a single task with its graph state, waits, checklist, history events, and safe body fields. */
  async getTaskDetail(state: LoadedProjectState, taskId: string) {
    const wanted = taskId.trim().toUpperCase();
    const loaded = state.tasks.find((t) => t.task.id === wanted);
    if (!loaded) return null;
    const fromOutside = loaded.task.origin.startsWith('issue:');
    const log = await readEvents(eventsLogPath(state.project.root));
    const events: CoopEvent[] = log.events.filter((e) => e.task_id === loaded.task.id);
    return {
      task: loaded.task,
      state: state.graph.state(loaded.task.id),
      waits: state.graph.waits(loaded.task.id),
      checklist: scopeChecklist(loaded.body),
      events,
      ...(fromOutside ? { untrustedContent: loaded.body } : { body: loaded.body }),
    };
  }

  /** Owner action: reserves or clears `reviewer_family`, refusing the author's own model family. */
  async reserveReviewerFamily(
    project: ServerProject,
    taskId: string,
    family: string | null,
    now: Date,
  ): Promise<{ id: string; reviewer_family: string | null }> {
    const cleaned = family === null ? null : family.trim().toLowerCase();
    if (cleaned !== null && !/^[a-z0-9][a-z0-9-]*$/.test(cleaned)) {
      throw new ServerActionError(400, `Invalid model family "${family}".`);
    }
    const state = this.loadState(project);
    const wanted = taskId.trim().toUpperCase();
    const loaded = state.tasks.find((t) => t.task.id === wanted);
    if (!loaded) throw new ServerActionError(404, `There is no task ${wanted}.`);

    const authorFam = authorFamily(loaded.task);
    if (cleaned !== null && authorFam !== null && cleaned === authorFam.toLowerCase()) {
      throw new ServerActionError(
        409,
        `Reviewer family cannot be "${cleaned}": ${loaded.task.id} was written by the "${authorFam}" family. Choose another model family.`,
      );
    }

    const { task } = await updateTaskFile(loaded.file, (doc) => {
      doc.set('reviewer_family', cleaned);
    });
    await appendEvent(eventsLogPath(project.root), {
      at: now.toISOString(),
      type: 'note',
      actor: 'owner',
      task_id: task.id,
      note: cleaned ? `reviewer_family:${cleaned}` : 'reviewer_family:clear',
    });
    return { id: task.id, reviewer_family: task.reviewer_family };
  }

  /** What agents created that waits for the owner (main plan §4.5): proposals and new tasks. */
  inbox(project: ServerProject) {
    const state = this.loadState(project);
    const inbox = agentInbox(
      state.tasks.map((t) => t.task),
      readSeen(project.root),
    );
    const summary = (t: Task) => ({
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
    return {
      proposed: inbox.proposed.map(summary),
      newFromAgent: inbox.newFromAgent.map(summary),
      agentTasks: project.config.agentTasks,
    };
  }

  /** Owner actions on the inbox: accept or reject proposals, mark tasks as seen, the approval setting. */
  async inboxAction(
    project: ServerProject,
    action:
      | { type: 'accept' | 'reject' | 'seen'; ids: string[] }
      | { type: 'approval'; change: AgentTaskApproval },
    now: Date,
  ): Promise<{ ids?: string[]; agentTasks?: ProjectConfig['agentTasks'] }> {
    try {
      switch (action.type) {
        case 'accept':
          return { ids: await acceptProposals(project, action.ids, now) };
        case 'reject':
          return { ids: await rejectProposals(project, action.ids, now) };
        case 'seen':
          return { ids: await markSeen(project.root, action.ids) };
        case 'approval':
          return { agentTasks: await setAgentTaskApproval(project.root, action.change) };
      }
    } catch (error) {
      if (error instanceof CoopError) {
        const status = error.kind === 'usage' ? 400 : error.kind === 'not_found' ? 404 : 409;
        throw new ServerActionError(status, error.message);
      }
      throw error;
    }
  }

  /** Owner action: creates a new task by hand via the core authoring helper. */
  async createTaskByHand(
    project: ServerProject,
    input: NewTaskInput,
    now: Date,
  ): Promise<{ id: string; status: string }> {
    try {
      const created = await createTasks(project, [input], null, now);
      const task = created.tasks[0] as { id: string; status: string };
      return { id: task.id, status: task.status };
    } catch (error) {
      if (error instanceof CoopError) {
        const status = error.kind === 'usage' ? 400 : error.kind === 'not_found' ? 404 : 409;
        throw new ServerActionError(status, error.message);
      }
      throw error;
    }
  }

  /** Owner action: edits editable fields and/or Markdown body of a task under its per-file lock. */
  async editTaskByHand(
    project: ServerProject,
    taskId: string,
    patch: {
      title?: string;
      area?: string | null;
      estimate?: string | null;
      depends_on?: string[];
      files?: string[];
      body?: string;
    },
    now: Date,
  ): Promise<{ id: string }> {
    const state = this.loadState(project);
    const wanted = taskId.trim().toUpperCase();
    const loaded = state.tasks.find((t) => t.task.id === wanted);
    if (!loaded) throw new ServerActionError(404, `There is no task ${wanted}.`);

    const nextTitle = patch.title !== undefined ? patch.title.trim() : loaded.task.title;
    if (!nextTitle) {
      throw new ServerActionError(400, 'A task needs a title.');
    }

    const nextEstimate =
      patch.estimate !== undefined ? patch.estimate?.trim() || null : loaded.task.estimate;
    if (nextEstimate !== null) {
      if (loaded.task.kind === 'epic') {
        if (!/^\d+(\.\d+)?d$/.test(nextEstimate)) {
          throw new ServerActionError(
            400,
            `${nextTitle}: the estimate is days such as 0.5d or 1d, not "${nextEstimate}".`,
          );
        }
      } else {
        const problems = sizingProblems(
          {
            title: nextTitle,
            kind: loaded.task.kind,
            estimate: nextEstimate,
            scope: [],
            definitionOfDone: [],
            dependsOn: [],
            files: [],
          },
          { strict: false },
        );
        if (problems.length > 0) {
          throw new ServerActionError(400, problems.join(' '));
        }
      }
    }

    let nextDepends: string[] | undefined;
    if (patch.depends_on !== undefined) {
      const normalizedDepends = [
        ...new Set(patch.depends_on.map((d) => d.trim().toUpperCase()).filter(Boolean)),
      ];
      nextDepends = normalizedDepends;
      const knownIds = new Set(state.tasks.map((t) => t.task.id));
      for (const dep of normalizedDepends) {
        const parsed = taskIdSchema.safeParse(dep);
        if (!parsed.success) {
          throw new ServerActionError(
            400,
            `Invalid dependency "${dep}": ${parsed.error.issues[0]?.message ?? 'invalid task id'}.`,
          );
        }
        if (dep === loaded.task.id) {
          throw new ServerActionError(409, `${loaded.task.id} cannot depend on itself.`);
        }
        if (!knownIds.has(dep)) {
          throw new ServerActionError(
            400,
            `Unknown dependency "${dep}": no such task in this project.`,
          );
        }
      }
      const candidateTasks = state.tasks.map((t) =>
        t.task.id === loaded.task.id ? { ...t.task, depends_on: normalizedDepends } : t.task,
      );
      const candidateGraph = new TaskGraph(candidateTasks);
      const cycleProblem = candidateGraph.problems.find((p) => p.kind === 'cycle');
      if (cycleProblem) {
        throw new ServerActionError(409, cycleProblem.message);
      }
    }

    let updatedTask: Task;
    try {
      const { task } = await updateTaskFile(loaded.file, (doc) => {
        if (patch.title !== undefined) doc.set('title', nextTitle);
        if (patch.area !== undefined) doc.set('area', patch.area?.trim() || null);
        if (patch.estimate !== undefined) doc.set('estimate', nextEstimate);
        if (nextDepends !== undefined) doc.set('depends_on', nextDepends);
        if (patch.files !== undefined)
          doc.set('files', patch.files.map((f) => f.trim()).filter(Boolean));
        if (patch.body !== undefined) doc.body = patch.body;
      });
      updatedTask = task;
    } catch (error) {
      if (error instanceof InvalidTaskFileError) {
        throw new ServerActionError(400, error.problems.map((p) => p.reason).join(' '));
      }
      throw error;
    }
    await appendEvent(eventsLogPath(project.root), {
      at: now.toISOString(),
      type: 'note',
      actor: 'owner',
      task_id: updatedTask.id,
      note: 'edited',
    });
    return { id: updatedTask.id };
  }

  /** Owner action: sets or clears `assignee` on a task under its per-file lock. */
  async assignTask(
    project: ServerProject,
    taskId: string,
    assignee: string | null,
    now: Date,
  ): Promise<{ id: string; assignee: string | null }> {
    if (assignee !== null) {
      const check = agentIdSchema.safeParse(assignee);
      if (!check.success) {
        throw new ServerActionError(400, check.error.issues[0]?.message ?? 'Invalid assignee.');
      }
    }
    const state = this.loadState(project);
    const wanted = taskId.trim().toUpperCase();
    const loaded = state.tasks.find((t) => t.task.id === wanted);
    if (!loaded) throw new ServerActionError(404, `There is no task ${wanted}.`);

    const { task } = await updateTaskFile(loaded.file, (doc) => {
      doc.set('assignee', assignee);
    });
    await appendEvent(eventsLogPath(project.root), {
      at: now.toISOString(),
      type: 'status_change',
      actor: 'owner',
      task_id: task.id,
      from: task.status,
      to: task.status,
      note: assignee ? `assign:${assignee}` : 'unassign',
    });
    return { id: task.id, assignee: task.assignee };
  }

  /**
   * Executes a state-machine transition (accept, take, submit, take_review, review, repair_done,
   * release, block, unblock, merge) enforcing readiness, file overlaps, and `authorize` under lock.
   */
  async performAction(
    project: ServerProject,
    taskId: string,
    action: TaskAction,
    actor: Actor,
    now: Date,
  ): Promise<{
    id: string;
    action: TaskAction['type'];
    from: string;
    to: string;
    changes: TaskChanges;
  }> {
    const state = this.loadState(project);
    const wanted = taskId.trim().toUpperCase();
    const loaded = state.tasks.find((t) => t.task.id === wanted);
    if (!loaded) throw new ServerActionError(404, `There is no task ${wanted}.`);
    const all = state.tasks.map((t) => t.task);

    if (action.type === 'take') {
      if (loaded.task.status === 'todo' && !state.graph.isReady(loaded.task.id)) {
        const waits = state.graph.waits(loaded.task.id);
        throw new ServerActionError(
          409,
          `${loaded.task.id} is not ready: waits for ${[...waits.tasks, ...waits.questions].join(', ') || 'a plan problem'}.`,
        );
      }
      for (const other of all) {
        if (
          other.id === loaded.task.id ||
          (other.status !== 'in_progress' && other.status !== 'repair')
        )
          continue;
        const overlap = taskOverlap(loaded.task, other);
        if (overlap.length > 0) {
          throw new ServerActionError(
            409,
            `${loaded.task.id} overlaps files with ${other.id} (${overlap.map(([a, b]) => `${a} ~ ${b}`).join(', ')}).`,
          );
        }
      }
    }

    const mode = project.config.workMode;
    if (authorize(loaded.task, action, actor, all, mode).ok) {
      const problem = await handInProblem(project, loaded.task, action);
      if (problem) throw new ServerActionError(409, problem);
    }
    const { task, result } = await updateTaskFile(loaded.file, (document, current) => {
      const check = authorize(current, action, actor, all, mode);
      if (!check.ok) throw new ServerActionError(409, check.reason);
      applyChanges(document, check.changes);
      return { from: current.status, changes: check.changes };
    });

    if (actor.kind === 'agent') {
      const presence = this.getPresence(project.id);
      if (!presence.touch(actor.id, now)) {
        presence.hello(
          {
            id: actor.id,
            tool: toolOf(actor.id),
            family: actor.family,
            model: null,
            session: 'http',
          },
          now,
        );
      }
    }

    await appendEvent(eventsLogPath(project.root), {
      at: now.toISOString(),
      type: action.type === 'merge' ? 'merge' : 'status_change',
      actor: actor.kind === 'owner' ? 'owner' : actor.id,
      ...(actor.kind === 'agent' ? { actor_family: actor.family } : {}),
      task_id: task.id,
      from: result.from,
      to: task.status,
      note:
        action.type === 'set_status' && action.reason?.trim()
          ? `set_status: ${action.reason.trim()}`
          : actionNote(action, task.status, mode),
    });

    return {
      id: task.id,
      action: action.type,
      from: result.from,
      to: task.status,
      changes: result.changes,
    };
  }
}
