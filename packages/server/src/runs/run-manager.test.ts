import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { STDIN_QUERY } from '@cooperationai/adapters';
import { parseProjectConfig } from '@cooperationai/core';
import type { ServerProject } from '../project-store.js';
import { LiveEventHub } from '../watcher.js';
import { isPidAlive, killProcessTree } from './process-tree.js';
import { RunManager, updateRunsConfig } from './run-manager.js';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function makeFakeProject(root: string, configJson?: Record<string, unknown>): ServerProject {
  const coopDir = join(root, '.coop');
  const tasksDir = join(root, 'docs', 'plans', 'tasks');
  mkdirSync(coopDir, { recursive: true });
  mkdirSync(tasksDir, { recursive: true });
  const text = JSON.stringify(configJson ?? {}, null, 2);
  writeFileSync(join(coopDir, 'config.json'), `${text}\n`, 'utf8');
  const parsed = parseProjectConfig(text, join(coopDir, 'config.json'));
  if (!parsed.ok) throw new Error(parsed.reason);
  return {
    id: 'demo',
    name: 'Demo',
    root,
    coopDir,
    tasksDir,
    planFile: join(coopDir, 'plan.md'),
    config: parsed.config,
  };
}

async function waitFor(fn: () => boolean, timeoutMs = 8000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (fn()) return;
    await new Promise((r) => setTimeout(r, 40));
  }
  throw new Error(`Timed out after ${timeoutMs}ms waiting for condition.`);
}

afterEach(() => {
  while (tempDirs.length) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 15, retryDelay: 100 });
  }
});

describe('RunManager (CA-30)', () => {
  it('runs a fake agent in a registered git worktree, ignores arbitrary worktree paths, saves output in .coop/runs/, and passes permission flags only when configured', async () => {
    const root = makeTempDir('coop-runs-proj-');
    const wtDir = join(makeTempDir('coop-runs-wt-parent-'), 'wt-CA-01');
    const foreignDir = makeTempDir('coop-runs-foreign-');
    const git = (cwd: string, args: string[]) =>
      execFileSync('git', args, { cwd, stdio: 'ignore' });
    git(root, ['init', '-b', 'main']);
    git(root, ['config', 'user.email', 'test@example.com']);
    git(root, ['config', 'user.name', 'Test']);
    writeFileSync(join(root, 'README.md'), '# Demo\n', 'utf8');
    git(root, ['add', 'README.md']);
    git(root, ['commit', '-m', 'init']);
    git(root, ['worktree', 'add', '-b', 'feat/ca-01', wtDir, 'main']);

    const scriptPath = join(root, 'fake-echo-agent.mjs');
    writeFileSync(
      scriptPath,
      [
        'import { readFileSync } from "node:fs";',
        'const stdin = readFileSync(0, "utf8");',
        'console.log("CWD=" + process.cwd());',
        'console.log("ARGS=" + JSON.stringify(process.argv.slice(2)));',
        'console.log("STDIN=" + JSON.stringify(stdin));',
      ].join('\n'),
      'utf8',
    );

    const hub = new LiveEventHub();
    const runs = new RunManager(hub, {
      commandOverrides: {
        'claude-code': { command: process.execPath, prependArgs: [scriptPath] },
      },
    });

    try {
      // 1. Default config: registered worktree is used, no permission flags.
      const project = makeFakeProject(root);
      const task = {
        id: 'CA-01',
        title: 'Test task',
        author: null,
        author_family: null,
        worktree: wtDir,
      };
      const first = await runs.startRun(project, task, {
        taskId: 'CA-01',
        agentId: 'claude-code',
        role: 'author',
        prompt: 'Do CA-01',
      });

      await waitFor(() => runs.listRuns(project, 'CA-01')[0]?.status === 'succeeded');
      const firstLog = runs.readRunLog(project, first.id);
      expect(firstLog.status).toBe('succeeded');
      expect(firstLog.output.toLowerCase()).toContain(`cwd=${wtDir.toLowerCase()}`);
      expect(firstLog.output).toContain(`ARGS=${JSON.stringify(['-p', STDIN_QUERY])}`);
      expect(firstLog.output).toContain('STDIN="Do CA-01"');
      expect(existsSync(join(root, '.coop', 'runs', `${first.id}.log`))).toBe(true);
      expect(existsSync(join(root, '.coop', 'runs', `${first.id}.json`))).toBe(true);

      // 2. Arbitrary unregistered folder in task.worktree falls back to project.root.
      const foreignRun = await runs.startRun(
        project,
        { ...task, id: 'CA-02', worktree: foreignDir },
        { taskId: 'CA-02', agentId: 'claude-code', role: 'author', prompt: 'Foreign check' },
      );
      await waitFor(() => runs.readRunLog(project, foreignRun.id).status === 'succeeded');
      expect(runs.readRunLog(project, foreignRun.id).output.toLowerCase()).toContain(
        `cwd=${root.toLowerCase()}`,
      );

      // 3. Owner configures permission flags -> passed to command.
      const updated = await updateRunsConfig(root, {
        permissionFlags: { 'claude-code': ['--allow-edit', '--verbose'] },
      });
      expect(updated.permissionFlags).toEqual({ 'claude-code': ['--allow-edit', '--verbose'] });
      const reloadedProject: ServerProject = {
        ...project,
        config: { ...project.config, runs: updated },
      };
      const second = await runs.startRun(reloadedProject, task, {
        taskId: 'CA-01',
        agentId: 'claude-code',
        role: 'author',
        prompt: 'Do CA-01 again',
      });
      await waitFor(() => runs.readRunLog(reloadedProject, second.id).status === 'succeeded');
      const secondLog = runs.readRunLog(reloadedProject, second.id);
      expect(secondLog.output).toContain(
        `ARGS=${JSON.stringify(['--allow-edit', '--verbose', '-p', STDIN_QUERY])}`,
      );
      expect(secondLog.output).toContain('STDIN="Do CA-01 again"');
    } finally {
      await runs.stopAll();
      hub.close();
    }
  });

  it('delivers the full multi-paragraph prompt via stdin to a .cmd/.sh shim without cmd.exe truncation or injection', async () => {
    // A space in the folder name, as in a Windows user name: the .cmd line must stay intact (CA-40).
    const root = makeTempDir('coop-runs shim-');
    const capturedPath = join(root, 'captured.json');
    const pwnedPath = join(root, 'pwned.txt');
    const workerScript = join(root, 'shim-worker.mjs');
    writeFileSync(
      workerScript,
      [
        'import { readFileSync, writeFileSync } from "node:fs";',
        'const stdin = readFileSync(0, "utf8");',
        `writeFileSync(${JSON.stringify(capturedPath)}, JSON.stringify({ argv: process.argv.slice(2), stdin }), "utf8");`,
        'console.log("SHIM_OK");',
      ].join('\n'),
      'utf8',
    );

    const shimPath =
      process.platform === 'win32' ? join(root, 'fake-claude.cmd') : join(root, 'fake-claude.sh');
    if (process.platform === 'win32') {
      writeFileSync(
        shimPath,
        `@echo off\r\n"${process.execPath}" "${workerScript}" %*\r\n`,
        'utf8',
      );
    } else {
      writeFileSync(
        shimPath,
        `#!/bin/sh\nexec "${process.execPath}" "${workerScript}" "$@"\n`,
        'utf8',
      );
      chmodSync(shimPath, 0o755);
    }

    const hub = new LiveEventHub();
    const runs = new RunManager(hub, {
      commandOverrides: { 'claude-code': shimPath },
    });

    try {
      const project = makeFakeProject(root);
      const hostileTitle = `Fix login" & echo hacked> "${pwnedPath}" & rem "`;
      const run = await runs.startRun(
        project,
        {
          id: 'CA-09',
          title: hostileTitle,
          author: null,
          author_family: null,
          worktree: null,
        },
        { taskId: 'CA-09', agentId: 'claude-code', role: 'author' },
      );

      await waitFor(() => runs.readRunLog(project, run.id).status === 'succeeded');
      expect(existsSync(pwnedPath)).toBe(false);
      const captured = JSON.parse(readFileSync(capturedPath, 'utf8')) as {
        argv: string[];
        stdin: string;
      };
      expect(captured.argv).toEqual(['-p', STDIN_QUERY]);
      // Multi-paragraph role prompt arrives intact (first line, hostile title, and final paragraph).
      expect(captured.stdin).toContain('You work as **claude-code**');
      expect(captured.stdin).toContain(hostileTitle);
      expect(captured.stdin).toContain('Finish after this one task:');

      // Unsafe cmd.exe metacharacters in permissionFlags are refused on Windows .cmd shims.
      if (process.platform === 'win32') {
        const badConfigProject = makeFakeProject(root, {
          runs: { permissionFlags: { 'claude-code': ['--ok&calc'] } },
        });
        await expect(
          runs.startRun(
            badConfigProject,
            { id: 'CA-10', title: 'Bad flag', author: null, author_family: null, worktree: null },
            { taskId: 'CA-10', agentId: 'claude-code', role: 'author' },
          ),
        ).rejects.toMatchObject({ statusCode: 400 });
      }
    } finally {
      await runs.stopAll();
      hub.close();
    }
  });

  it('refuses agents whose headless command the docs do not confirm, with the reason (CA-40)', async () => {
    const root = makeTempDir('coop-runs-unconfirmed-');
    const marker = join(root, 'started.txt');
    const script = join(root, 'agent.mjs');
    writeFileSync(
      script,
      `import { writeFileSync } from "node:fs"; writeFileSync(${JSON.stringify(marker)}, "x");`,
      'utf8',
    );
    const hub = new LiveEventHub();
    const runs = new RunManager(hub, {
      commandOverrides: {
        antigravity: { command: process.execPath, prependArgs: [script] },
        opencode: { command: process.execPath, prependArgs: [script] },
      },
    });
    try {
      const project = makeFakeProject(root);
      for (const agentId of ['antigravity', 'opencode']) {
        await expect(
          runs.startRun(
            project,
            { id: 'CA-11', title: 'X', author: null, author_family: null, worktree: null },
            { taskId: 'CA-11', agentId, role: 'author', prompt: 'Hi' },
          ),
        ).rejects.toMatchObject({
          statusCode: 400,
          message: expect.stringMatching(/cannot be started from the page yet: its documentation/),
        });
      }
      expect(existsSync(marker)).toBe(false);
      expect(existsSync(join(root, '.coop', 'runs'))).toBe(false);
    } finally {
      await runs.stopAll();
      hub.close();
    }
  });

  it('stop terminates the agent and leaves no child process alive (DoD)', async () => {
    const root = makeTempDir('coop-runs-tree-');
    const childPidFile = join(root, 'child.pid');
    const scriptPath = join(root, 'fake-tree-agent.mjs');
    writeFileSync(
      scriptPath,
      [
        'import { spawn } from "node:child_process";',
        'import { writeFileSync } from "node:fs";',
        'const child = spawn(',
        '  process.execPath,',
        '  ["-e", "console.log(process.pid); setInterval(() => {}, 1000);"],',
        '  { stdio: ["ignore", "pipe", "ignore"], detached: process.platform === "win32", windowsHide: true },',
        ');',
        'child.stdout.once("data", (chunk) => {',
        `  writeFileSync(${JSON.stringify(childPidFile)}, chunk.toString("utf8").trim(), "utf8");`,
        '  console.log("READY child=" + chunk.toString("utf8").trim());',
        '});',
        'setInterval(() => {}, 1000);',
      ].join('\n'),
      'utf8',
    );

    const hub = new LiveEventHub();
    const runs = new RunManager(hub, {
      commandOverrides: {
        'gemini-cli': { command: process.execPath, prependArgs: [scriptPath] },
      },
    });

    const project = makeFakeProject(root);
    let childPid = -1;
    try {
      const record = await runs.startRun(
        project,
        { id: 'CA-02', title: 'Tree test', author: null, author_family: null, worktree: null },
        { taskId: 'CA-02', agentId: 'gemini-cli', role: 'author', prompt: 'Sleep' },
      );

      await waitFor(
        () => existsSync(childPidFile) && readFileSync(childPidFile, 'utf8').trim() !== '',
      );
      childPid = Number.parseInt(readFileSync(childPidFile, 'utf8').trim(), 10);
      expect(Number.isInteger(childPid) && childPid > 0).toBe(true);
      expect(record.pid).not.toBeNull();
      expect(isPidAlive(record.pid ?? -1)).toBe(true);
      expect(isPidAlive(childPid)).toBe(true);

      const stopped = await runs.stopRun(project, record.id);
      expect(stopped.status).toBe('stopped');

      await waitFor(() => !isPidAlive(childPid) && !isPidAlive(record.pid ?? -1), 2500);
      expect(isPidAlive(record.pid ?? -1)).toBe(false);
      expect(isPidAlive(childPid)).toBe(false);
    } finally {
      await runs.stopAll();
      if (childPid > 0 && isPidAlive(childPid)) {
        await killProcessTree(childPid);
      }
      hub.close();
    }
  });

  it('enforces one active run per task independently of maxParallel', async () => {
    const root = makeTempDir('coop-runs-pertask-');
    const scriptPath = join(root, 'fake-sleeper.mjs');
    writeFileSync(scriptPath, 'setInterval(() => {}, 1000);\n', 'utf8');

    const hub = new LiveEventHub();
    const runs = new RunManager(hub, {
      commandOverrides: {
        'claude-code': { command: process.execPath, prependArgs: [scriptPath] },
        codex: { command: process.execPath, prependArgs: [scriptPath] },
      },
    });

    // maxParallel is 2, so only the per-task guard can reject a second run on CA-01.
    const project = makeFakeProject(root, { runs: { maxParallel: 2 } });
    const task1 = { id: 'CA-01', title: 'One', author: null, author_family: null, worktree: null };
    const task2 = { id: 'CA-02', title: 'Two', author: null, author_family: null, worktree: null };

    try {
      await runs.startRun(project, task1, {
        taskId: 'CA-01',
        agentId: 'claude-code',
        role: 'author',
      });

      await expect(
        runs.startRun(project, task1, {
          taskId: 'CA-01',
          agentId: 'codex',
          role: 'author',
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        message: expect.stringContaining('already active for CA-01'),
      });

      // A different task still fits within maxParallel=2.
      const r2 = await runs.startRun(project, task2, {
        taskId: 'CA-02',
        agentId: 'codex',
        role: 'author',
      });
      expect(r2.status).toBe('running');
    } finally {
      await runs.stopAll();
      hub.close();
    }
  });

  it('enforces parallel run limit and cross-family reviewer rule', async () => {
    const root = makeTempDir('coop-runs-limit-');
    const scriptPath = join(root, 'fake-sleeper.mjs');
    writeFileSync(
      scriptPath,
      ['console.log("SLEEPING");', 'setInterval(() => {}, 1000);'].join('\n'),
      'utf8',
    );

    const hub = new LiveEventHub();
    const runs = new RunManager(hub, {
      commandOverrides: {
        'claude-code': { command: process.execPath, prependArgs: [scriptPath] },
        codex: { command: process.execPath, prependArgs: [scriptPath] },
      },
    });

    const project = makeFakeProject(root, { runs: { maxParallel: 1 } });
    const task1 = {
      id: 'CA-01',
      title: 'One',
      author: 'claude-code',
      author_family: 'claude',
      worktree: null,
    };
    const task2 = {
      id: 'CA-02',
      title: 'Two',
      author: null,
      author_family: null,
      worktree: null,
    };

    try {
      await expect(
        runs.startRun(project, task1, {
          taskId: 'CA-01',
          agentId: 'claude-code',
          family: 'claude',
          role: 'reviewer',
        }),
      ).rejects.toMatchObject({ statusCode: 409 });

      const r1 = await runs.startRun(project, task1, {
        taskId: 'CA-01',
        agentId: 'claude-code',
        role: 'author',
      });

      await expect(
        runs.startRun(project, task2, {
          taskId: 'CA-02',
          agentId: 'codex',
          role: 'author',
        }),
      ).rejects.toMatchObject({ statusCode: 409 });

      await runs.stopAll();
      expect(runs.readRunLog(project, r1.id).status).toBe('stopped');
    } finally {
      await runs.stopAll();
      hub.close();
    }
  });
});
