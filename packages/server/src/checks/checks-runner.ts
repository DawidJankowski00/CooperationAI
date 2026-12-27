import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { promisify } from 'node:util';
import { withMergeLock } from '@cooperationai/core';
import { ServerActionError, type ServerProject } from '../project-store.js';
import { killProcessTree } from '../runs/process-tree.js';

const execFileAsync = promisify(execFile);
/** The end of a check's output says what failed, so that part is kept. */
const MAX_OUTPUT = 64_000;

export interface ChecksState {
  status: 'idle' | 'running' | 'passed' | 'failed' | 'stopped';
  startedAt: string | null;
  finishedAt: string | null;
  /** The main checkout's commit when the checks started. */
  commit: string | null;
  /** The command that runs now. */
  current: string | null;
  results: { command: string; exitCode: number; output: string }[];
  message: string | null;
}

interface Active {
  child: ChildProcess | null;
  stopped: boolean;
  done: Promise<void>;
}

const IDLE: ChecksState = {
  status: 'idle',
  startedAt: null,
  finishedAt: null,
  commit: null,
  current: null,
  results: [],
  message: null,
};

/**
 * "Run the checks now" (CA-48): the project's own checks, one after another, in the main checkout.
 * Meant for work modes in which neither agents nor merges run them. Holds the merge lock, so the
 * files do not change under the checks. The last result is kept while the server runs.
 */
export class ChecksRunner {
  private readonly states = new Map<string, ChecksState>();
  private readonly active = new Map<string, Active>();

  constructor(
    private readonly options: {
      now: () => Date;
      env?: NodeJS.ProcessEnv;
      onChanged: (projectId: string) => void;
      /** After a run: tasks that could not merge meanwhile get their turn. */
      onFinished: (projectId: string) => Promise<void>;
    },
  ) {}

  state(projectId: string): ChecksState {
    return structuredClone(this.states.get(projectId) ?? IDLE);
  }

  start(project: ServerProject): ChecksState {
    if (this.active.has(project.id))
      throw new ServerActionError(409, 'The checks are already running.');
    const checks = [...project.config.checks];
    if (checks.length === 0)
      throw new ServerActionError(409, 'This project has no checks in .coop/config.json.');
    const state: ChecksState = {
      ...IDLE,
      results: [],
      status: 'running',
      startedAt: this.options.now().toISOString(),
    };
    this.states.set(project.id, state);
    const active: Active = { child: null, stopped: false, done: Promise.resolve() };
    this.active.set(project.id, active);
    active.done = this.run(project, checks, state, active);
    return this.state(project.id);
  }

  async stop(projectId: string): Promise<ChecksState> {
    const active = this.active.get(projectId);
    if (!active) throw new ServerActionError(409, 'No checks are running.');
    active.stopped = true;
    if (active.child?.pid) await killProcessTree(active.child.pid);
    await active.done;
    return this.state(projectId);
  }

  async stopAll(): Promise<void> {
    await Promise.allSettled([...this.active.keys()].map((id) => this.stop(id)));
  }

  private async run(
    project: ServerProject,
    checks: readonly string[],
    state: ChecksState,
    active: Active,
  ): Promise<void> {
    try {
      const locked = await withMergeLock(project.root, async () => {
        state.commit = await headOf(project.root);
        for (const command of checks) {
          if (active.stopped) return;
          state.current = command;
          this.options.onChanged(project.id);
          const result = await this.runOne(command, project.root, active);
          if (active.stopped) return;
          state.results.push(result);
          if (result.exitCode !== 0) return;
        }
      });
      const passed = locked.ok && state.results.every((r) => r.exitCode === 0);
      state.status = active.stopped ? 'stopped' : passed ? 'passed' : 'failed';
      if (!locked.ok) state.message = locked.message;
    } catch (error) {
      state.status = 'failed';
      state.message = error instanceof Error ? error.message : String(error);
    }
    state.current = null;
    state.finishedAt = this.options.now().toISOString();
    this.active.delete(project.id);
    this.options.onChanged(project.id);
    await this.options.onFinished(project.id).catch(() => undefined);
  }

  private runOne(
    command: string,
    cwd: string,
    active: Active,
  ): Promise<{ command: string; exitCode: number; output: string }> {
    return new Promise((resolve) => {
      const child = spawn(command, {
        cwd,
        env: this.options.env ?? process.env,
        shell: true,
        windowsHide: true,
        // On POSIX the shell leads its own group, so stopping reaches what it started.
        detached: process.platform !== 'win32',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      active.child = child;
      let output = '';
      const append = (chunk: Buffer) => {
        output = (output + chunk.toString('utf8')).slice(-MAX_OUTPUT);
      };
      child.stdout.on('data', append);
      child.stderr.on('data', append);
      const finish = (exitCode: number) => {
        active.child = null;
        resolve({ command, exitCode, output: output.trim() });
      };
      child.on('error', (error) => {
        output += error.message;
        finish(1);
      });
      child.on('close', (code) => finish(code ?? 1));
    });
  }
}

async function headOf(root: string): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync('git', ['rev-parse', '--short', 'HEAD'], {
      cwd: root,
      windowsHide: true,
    });
    return stdout.trim() || null;
  } catch {
    return null;
  }
}
