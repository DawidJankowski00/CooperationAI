import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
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
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('RunManager (CA-30)', () => {
  it('runs a fake agent in the task worktree, saves output in .coop/runs/, and passes permission flags only when configured', async () => {
    const root = makeTempDir('coop-runs-proj-');
    const worktree = makeTempDir('coop-runs-wt-');
    const scriptPath = join(root, 'fake-echo-agent.mjs');
    writeFileSync(
      scriptPath,
      [
        'console.log("CWD=" + process.cwd());',
        'console.log("ARGS=" + JSON.stringify(process.argv.slice(2)));',
      ].join('\n'),
      'utf8',
    );

    const hub = new LiveEventHub();
    const runs = new RunManager(hub, {
      commandOverrides: {
        'claude-code': { command: process.execPath, prependArgs: [scriptPath] },
      },
    });

    // 1. Default config: no permission flags.
    const project = makeFakeProject(root);
    const task = {
      id: 'CA-01',
      title: 'Test task',
      author: null,
      author_family: null,
      worktree,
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
    expect(firstLog.output).toContain(`CWD=${worktree}`);
    expect(firstLog.output).toContain('ARGS=["-p","Do CA-01"]');
    expect(existsSync(join(root, '.coop', 'runs', `${first.id}.log`))).toBe(true);
    expect(existsSync(join(root, '.coop', 'runs', `${first.id}.json`))).toBe(true);

    // 2. Owner configures permission flags -> passed to command.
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
    expect(secondLog.output).toContain('ARGS=["--allow-edit","--verbose","-p","Do CA-01 again"]');

    await runs.stopAll();
    hub.close();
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

      // Wait briefly for OS process table cleanup after termination.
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

  it('enforces parallel run limit, one active run per task, and cross-family reviewer rule', async () => {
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
      // Cross-family reviewer rule refused before spawning.
      await expect(
        runs.startRun(project, task1, {
          taskId: 'CA-01',
          agentId: 'claude-code',
          family: 'claude',
          role: 'reviewer',
        }),
      ).rejects.toMatchObject({ statusCode: 409 });

      // Start first run.
      const r1 = await runs.startRun(project, task1, {
        taskId: 'CA-01',
        agentId: 'claude-code',
        role: 'author',
      });

      // Duplicate run on same task -> 409.
      await expect(
        runs.startRun(project, task1, {
          taskId: 'CA-01',
          agentId: 'codex',
          role: 'author',
        }),
      ).rejects.toMatchObject({ statusCode: 409 });

      // Second concurrent run when maxParallel is 1 -> 409.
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
