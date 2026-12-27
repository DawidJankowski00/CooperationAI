import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import {
  UNSAFE_CMD_ARG,
  adapterById,
  adapterSupportsHeadless,
  buildHeadlessCommand,
  headlessStatus,
} from '@cooperationai/adapters';
import {
  authorFamily,
  parseProjectConfig,
  projectConfigPath,
  resolveExecutable,
  rolePrompt,
  withFileLock,
  writeFileAtomic,
  type ProjectConfig,
  type PromptLanguage,
  type Role,
} from '@cooperationai/core';
import { buildRunHistory, type HistoryTask, type RunHistory } from './history.js';
import { ServerActionError, type ServerProject } from '../project-store.js';
import type { LiveEventHub } from '../watcher.js';
import { killProcessTree } from './process-tree.js';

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

export interface CommandOverride {
  command: string;
  prependArgs?: readonly string[];
}

export interface RunManagerOptions {
  /** Override executables per adapter id (used by tests with fake agent executables). */
  commandOverrides?: Readonly<Record<string, string | CommandOverride>>;
  /** Environment passed to spawned agent processes (defaults to `process.env`). */
  env?: NodeJS.ProcessEnv;
  /** Clock for deterministic timestamps in tests. */
  now?: () => Date;
}

export interface StartRunInput {
  taskId: string;
  agentId: string;
  family?: string;
  role: Role;
  language?: PromptLanguage;
  /** Optional custom prompt override (defaults to core `rolePrompt`). */
  prompt?: string;
}

interface ActiveRun {
  record: RunRecord;
  child: ChildProcess;
  logPath: string;
  metaPath: string;
  stopping: boolean;
  done: Promise<void>;
}

const RUNS_DIR_REL = '.coop/runs';

function runsDir(projectRoot: string): string {
  return join(projectRoot, RUNS_DIR_REL);
}

function makeRunId(taskId: string, now: Date): string {
  const stamp = now
    .toISOString()
    .replace(/[-:.TZ]/g, '')
    .slice(0, 14);
  const rand = randomBytes(3).toString('hex');
  return `${taskId.toLowerCase()}-${stamp}-${rand}`;
}

function normalizeForCompare(p: string): string {
  const resolved = resolve(p).replaceAll('\\', '/').replace(/\/+$/, '');
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

/** Quotes one argument for a cmd.exe line; the caller has refused `"` and other metacharacters. */
function quoteForCmd(arg: string): string {
  return arg === '' || /\s/.test(arg) ? `"${arg}"` : arg;
}

/**
 * Returns `worktree` only when it exists AND is a registered git worktree of `projectRoot`;
 * otherwise falls back to `projectRoot` so an untrusted task file cannot point a run at an
 * arbitrary folder on disk.
 */
function resolveSafeWorkdir(projectRoot: string, worktree: string | null): string {
  if (!worktree || !existsSync(worktree)) return projectRoot;
  try {
    const out = execFileSync('git', ['worktree', 'list', '--porcelain'], {
      cwd: projectRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
    });
    const wanted = normalizeForCompare(worktree);
    for (const line of out.split(/\r?\n/)) {
      if (!line.startsWith('worktree ')) continue;
      const entry = line.slice('worktree '.length).trim();
      if (entry && normalizeForCompare(entry) === wanted) {
        return worktree;
      }
    }
  } catch {
    // Not a git repository or git unavailable: stay in projectRoot.
  }
  return projectRoot;
}

/**
 * Starts, tracks, streams, and stops CLI agent runs for projects (main plan §13, CA-30).
 * Only PIDs spawned by this manager are ever stopped. Output and metadata live in `.coop/runs/`.
 */
export class RunManager {
  private readonly activeRuns = new Map<string, ActiveRun>();
  private readonly options: RunManagerOptions;
  private readonly hub: LiveEventHub;

  constructor(hub: LiveEventHub, options: RunManagerOptions = {}) {
    this.hub = hub;
    this.options = options;
  }

  /** Lists all recorded runs for `project` (newest first), optionally filtered by `taskId`. */
  listRuns(project: ServerProject, taskId?: string): RunRecord[] {
    const dir = runsDir(project.root);
    const byId = new Map<string, RunRecord>();
    if (existsSync(dir)) {
      for (const name of readdirSync(dir)) {
        if (!name.endsWith('.json')) continue;
        try {
          const parsed = JSON.parse(readFileSync(join(dir, name), 'utf8')) as RunRecord;
          // A record without the fields the lists sort and group by is skipped (CA-32).
          if (
            parsed &&
            typeof parsed.id === 'string' &&
            typeof parsed.startedAt === 'string' &&
            typeof parsed.taskId === 'string' &&
            typeof parsed.agentId === 'string'
          )
            byId.set(parsed.id, parsed);
        } catch {
          // Ignore malformed metadata files.
        }
      }
    }
    for (const active of this.activeRuns.values()) {
      if (active.record.projectId === project.id) {
        byId.set(active.record.id, { ...active.record });
      }
    }
    const wantedTask = taskId?.trim().toUpperCase();
    return [...byId.values()]
      .filter((r) => !wantedTask || r.taskId === wantedTask)
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }

  /**
   * Run history and metrics per agent and per task (CA-32). A record whose id is not a plain run id
   * is left out, so a run's log is read only from `.coop/runs/<id>.log`.
   */
  history(project: ServerProject, tasks: readonly HistoryTask[], now: Date): RunHistory {
    const records = this.listRuns(project).filter((r) => /^[a-z0-9-]+$/i.test(r.id));
    const dir = runsDir(project.root);
    return buildRunHistory(
      records,
      tasks,
      (record) => {
        const logPath = join(dir, `${record.id}.log`);
        return existsSync(logPath) ? readFileSync(logPath, 'utf8') : '';
      },
      now,
    );
  }

  /** Reads the live or completed log output of a run. */
  readRunLog(
    project: ServerProject,
    runId: string,
  ): { id: string; status: RunStatus; output: string } {
    if (!/^[a-z0-9-]+$/i.test(runId)) {
      throw new ServerActionError(400, `Invalid run id "${runId}".`);
    }
    const active = this.activeRuns.get(runId);
    if (active && active.record.projectId === project.id) {
      const output = existsSync(active.logPath) ? readFileSync(active.logPath, 'utf8') : '';
      return { id: runId, status: active.record.status, output };
    }
    const metaPath = join(runsDir(project.root), `${runId}.json`);
    if (!existsSync(metaPath)) {
      throw new ServerActionError(404, `Run "${runId}" was not found.`);
    }
    const record = JSON.parse(readFileSync(metaPath, 'utf8')) as RunRecord;
    const logPath = join(runsDir(project.root), `${runId}.log`);
    const output = existsSync(logPath) ? readFileSync(logPath, 'utf8') : '';
    return { id: runId, status: record.status, output };
  }

  /** Starts a headless CLI agent run for `task` in its worktree (or project root). */
  async startRun(
    project: ServerProject,
    task: {
      id: string;
      title: string;
      author: string | null;
      author_family: string | null;
      worktree: string | null;
    },
    input: StartRunInput,
  ): Promise<RunRecord> {
    const nowFn = this.options.now ?? (() => new Date());
    const now = nowFn();
    const agentId = input.agentId.trim().toLowerCase();
    if (!adapterSupportsHeadless(agentId)) {
      throw new ServerActionError(400, `Agent "${agentId}" does not support headless CLI runs.`);
    }
    // Only commands confirmed by the agent's docs are started (CA-40).
    const status = headlessStatus(agentId);
    if (!status.startable) {
      throw new ServerActionError(
        400,
        `"${agentId}" cannot be started from the page yet: ${status.reason}. Use Copy prompt.`,
      );
    }

    const adapter = adapterById(agentId);
    const family = (input.family?.trim() || adapter?.defaultFamily || 'other').toLowerCase();
    if (input.role === 'reviewer') {
      const authFam = authorFamily(task);
      if (authFam && authFam.toLowerCase() === family) {
        throw new ServerActionError(
          409,
          `Cannot start "${agentId}" (${family}) as reviewer: ${task.id} was written by the "${authFam}" family.`,
        );
      }
    }

    // Enforce parallel run limit and one active run per task.
    const activeForProject = [...this.activeRuns.values()].filter(
      (a) => a.record.projectId === project.id && a.record.status === 'running',
    );
    if (activeForProject.some((a) => a.record.taskId === task.id)) {
      throw new ServerActionError(409, `A CLI run is already active for ${task.id}.`);
    }
    const maxParallel = project.config.runs.maxParallel;
    if (activeForProject.length >= maxParallel) {
      throw new ServerActionError(
        409,
        `Parallel run limit reached (${activeForProject.length}/${maxParallel}). Stop a running agent or raise runs.maxParallel.`,
      );
    }

    const cwd = resolveSafeWorkdir(project.root, task.worktree);
    const prompt =
      input.prompt ??
      rolePrompt(input.role, input.language ?? 'en', {
        agent: agentId,
        family,
        taskId: task.id,
        taskTitle: task.title,
        projectRoot: project.root,
        worktree: task.worktree,
        workMode: project.config.workMode,
      });

    const permissionFlags = project.config.runs.permissionFlags[agentId] ?? [];
    const override = this.options.commandOverrides?.[agentId];
    const overrideCmd = typeof override === 'string' ? override : override?.command;
    const prependArgs =
      typeof override === 'object' && override?.prependArgs ? override.prependArgs : [];

    let built;
    try {
      built = buildHeadlessCommand(agentId, {
        prompt,
        permissionFlags,
        ...(overrideCmd ? { commandOverride: overrideCmd } : {}),
      });
    } catch (error) {
      throw new ServerActionError(400, error instanceof Error ? error.message : String(error));
    }

    const env = this.options.env ?? process.env;
    const resolved = resolveExecutable(built.command, env);
    if (!resolved) {
      throw new ServerActionError(
        400,
        `Executable "${built.command}" for "${agentId}" was not found on PATH.`,
      );
    }

    const isBatch = process.platform === 'win32' && /\.(cmd|bat)$/i.test(resolved);
    const fullArgs = [...prependArgs, ...built.args];
    if (isBatch) {
      for (const arg of fullArgs) {
        if (UNSAFE_CMD_ARG.test(arg)) {
          throw new ServerActionError(
            400,
            `Argument "${arg}" contains characters unsafe for Windows .cmd execution.`,
          );
        }
      }
    }
    if (isBatch && /["%\r\n]/.test(resolved)) {
      throw new ServerActionError(
        400,
        `The path of "${built.command}" (${resolved}) contains characters unsafe for Windows .cmd execution.`,
      );
    }
    const spawnCmd = isBatch ? (env['ComSpec'] ?? 'cmd.exe') : resolved;
    // A .cmd shim runs through cmd.exe. The whole command line is quoted once more (`/s /c ""…""`),
    // so a path with spaces and an argument with spaces (the fixed -p query) both survive: without
    // it, cmd.exe strips the first and last quote of the line (CA-40).
    const spawnArgs = isBatch
      ? ['/d', '/s', '/c', `"${[resolved, ...fullArgs].map(quoteForCmd).join(' ')}"`]
      : fullArgs;

    const dir = runsDir(project.root);
    mkdirSync(dir, { recursive: true });
    const id = makeRunId(task.id, now);
    const logPath = join(dir, `${id}.log`);
    const metaPath = join(dir, `${id}.json`);
    const logFile = `${RUNS_DIR_REL}/${id}.log`;

    const child = spawn(spawnCmd, spawnArgs, {
      cwd,
      env,
      shell: false,
      detached: process.platform !== 'win32',
      windowsHide: true,
      windowsVerbatimArguments: isBatch,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    if (child.stdin) {
      child.stdin.on('error', () => {
        // Ignore EPIPE when the agent exits before consuming stdin.
      });
      child.stdin.end(built.stdin, 'utf8');
    }

    const record: RunRecord = {
      id,
      projectId: project.id,
      taskId: task.id,
      agentId,
      family,
      role: input.role,
      command: built.command,
      args: fullArgs,
      cwd,
      pid: child.pid ?? null,
      status: 'running',
      startedAt: now.toISOString(),
      finishedAt: null,
      exitCode: null,
      logFile,
    };

    await writeFileAtomic(metaPath, `${JSON.stringify(record, null, 2)}\n`);
    appendFileSync(logPath, '', 'utf8');

    let resolveDone!: () => void;
    const done = new Promise<void>((r) => {
      resolveDone = r;
    });

    const active: ActiveRun = {
      record,
      child,
      logPath,
      metaPath,
      stopping: false,
      done,
    };
    this.activeRuns.set(id, active);

    const onChunk = (chunk: Buffer) => {
      try {
        appendFileSync(logPath, chunk.toString('utf8'), 'utf8');
      } catch {
        // Ignore if temp folder removed during test teardown.
      }
      this.hub.emit(project.id, 'task_changed', {
        projectId: project.id,
        taskId: task.id,
        runId: id,
        at: nowFn().toISOString(),
      });
    };
    child.stdout?.on('data', onChunk);
    child.stderr?.on('data', onChunk);

    let finalized = false;
    const finalize = async (exitCode: number | null) => {
      if (finalized) return;
      finalized = true;
      active.record.finishedAt = nowFn().toISOString();
      active.record.exitCode = exitCode;
      active.record.status = active.stopping ? 'stopped' : exitCode === 0 ? 'succeeded' : 'failed';
      this.activeRuns.delete(id);
      try {
        await writeFileAtomic(metaPath, `${JSON.stringify(active.record, null, 2)}\n`);
      } catch {
        // Best-effort persistence if temp folder already removed.
      }
      this.hub.emit(project.id, 'task_changed', {
        projectId: project.id,
        taskId: task.id,
        runId: id,
        at: nowFn().toISOString(),
      });
      resolveDone();
    };

    child.on('error', (error) => {
      try {
        appendFileSync(logPath, `\n[spawn error] ${error.message}\n`, 'utf8');
      } catch {
        // Ignore.
      }
      void finalize(1);
    });
    child.on('close', (code) => {
      void finalize(code);
    });

    this.hub.emit(project.id, 'task_changed', {
      projectId: project.id,
      taskId: task.id,
      runId: id,
      at: now.toISOString(),
    });

    return { ...record };
  }

  /** Stops an active run started by this manager, terminating its entire process tree by PID. */
  async stopRun(project: ServerProject, runId: string): Promise<RunRecord> {
    const active = this.activeRuns.get(runId);
    if (!active || active.record.projectId !== project.id) {
      throw new ServerActionError(404, `No active run "${runId}" for project "${project.id}".`);
    }
    active.stopping = true;
    const pid = active.record.pid;
    if (pid !== null) {
      await killProcessTree(pid);
    }
    await active.done;
    return { ...active.record };
  }

  /** Stops every active run started by this manager (called during server shutdown). */
  async stopAll(): Promise<void> {
    const running = [...this.activeRuns.values()];
    await Promise.all(
      running.map(async (active) => {
        active.stopping = true;
        if (active.record.pid !== null) {
          await killProcessTree(active.record.pid);
        }
        await active.done;
      }),
    );
  }
}

/** Updates `runs.maxParallel` and/or `runs.permissionFlags` in `.coop/config.json` without touching other keys. */
export async function updateRunsConfig(
  projectRoot: string,
  change: {
    maxParallel?: number;
    permissionFlags?: Record<string, string[]>;
    /** Auto-dispatch on/off (pause / resume) and its agents (CA-31). */
    auto?: { enabled?: boolean; agents?: string[] };
  },
): Promise<ProjectConfig['runs']> {
  const path = projectConfigPath(projectRoot);
  await mkdir(dirname(path), { recursive: true });
  return withFileLock(path, async () => {
    let raw: Record<string, unknown> = {};
    if (existsSync(path)) {
      const text = readFileSync(path, 'utf8');
      const parsed = parseProjectConfig(text, path);
      if (!parsed.ok) {
        throw new ServerActionError(409, `${path} is not valid (${parsed.reason}); fix it first.`);
      }
      raw = JSON.parse(text) as Record<string, unknown>;
    }
    const current =
      typeof raw['runs'] === 'object' && raw['runs'] !== null
        ? (raw['runs'] as Record<string, unknown>)
        : {};
    const nextRuns: Record<string, unknown> = { ...current };
    if (change.maxParallel !== undefined) nextRuns['maxParallel'] = change.maxParallel;
    if (change.permissionFlags !== undefined) {
      const cleaned: Record<string, string[]> = {};
      for (const [k, v] of Object.entries(change.permissionFlags)) {
        const list = v.map((f) => f.trim()).filter(Boolean);
        if (list.length > 0) cleaned[k] = list;
      }
      nextRuns['permissionFlags'] = cleaned;
    }
    if (change.auto !== undefined) {
      const currentAuto =
        typeof nextRuns['auto'] === 'object' && nextRuns['auto'] !== null
          ? (nextRuns['auto'] as Record<string, unknown>)
          : {};
      const nextAuto: Record<string, unknown> = { ...currentAuto };
      if (change.auto.enabled !== undefined) nextAuto['enabled'] = change.auto.enabled;
      if (change.auto.agents !== undefined) {
        nextAuto['agents'] = [...new Set(change.auto.agents.map((a) => a.trim().toLowerCase()))]
          .filter(Boolean)
          .sort();
      }
      nextRuns['auto'] = nextAuto;
    }
    raw['runs'] = nextRuns;
    const text = `${JSON.stringify(raw, null, 2)}\n`;
    const checked = parseProjectConfig(text, path);
    if (!checked.ok) throw new ServerActionError(400, checked.reason);
    await writeFileAtomic(path, text);
    return checked.config.runs;
  });
}
