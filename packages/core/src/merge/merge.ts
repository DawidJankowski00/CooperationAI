import { execFile, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { authorize } from '../agents/rules.js';
import { appendEvent, eventsLogPath } from '../events/event-log.js';
import { loadProjectState, type Project } from '../project/project.js';
import { updateTaskFile } from '../tasks/files.js';
import { isMerged } from '../tasks/schema.js';
import { applyChanges } from '../tasks/state-machine.js';

const execFileAsync = promisify(execFile);

export interface CheckRunResult {
  command: string;
  exitCode: number;
  output: string;
}

export type MergeTaskResult =
  | {
      ok: true;
      id: string;
      sha: string;
      branch: string;
      checks: CheckRunResult[];
      worktreeRemoved: boolean;
    }
  | {
      ok: false;
      kind: 'not_found' | 'refused' | 'conflict' | 'checks_failed';
      message: string;
      failedCheck?: string;
      exitCode?: number;
      output?: string;
    };

export interface MergeTaskOptions {
  /** Clock for deterministic tests. */
  now?: Date;
  /** Override environment for check commands (defaults to `process.env`). */
  env?: NodeJS.ProcessEnv;
  /** Override check commands (defaults to `project.config.checks`). */
  checks?: readonly string[];
}

async function runGit(
  cwd: string,
  args: readonly string[],
): Promise<{ ok: boolean; stdout: string; stderr: string; exitCode: number }> {
  try {
    const { stdout, stderr } = await execFileAsync('git', [...args], {
      cwd,
      encoding: 'utf8',
      maxBuffer: 10 * 1024 * 1024,
    });
    return { ok: true, stdout: stdout.trim(), stderr: stderr.trim(), exitCode: 0 };
  } catch (error) {
    const err = error as { stdout?: string; stderr?: string; code?: number | string };
    return {
      ok: false,
      stdout: String(err.stdout ?? '').trim(),
      stderr: String(err.stderr ?? '').trim(),
      exitCode: typeof err.code === 'number' ? err.code : 1,
    };
  }
}

function runCheckCommand(
  command: string,
  cwd: string,
  env: NodeJS.ProcessEnv,
): Promise<CheckRunResult> {
  return new Promise((resolvePromise) => {
    const child = spawn(command, {
      cwd,
      env,
      shell: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    const append = (chunk: Buffer) => {
      if (output.length < 64_000) output += chunk.toString('utf8');
    };
    child.stdout?.on('data', append);
    child.stderr?.on('data', append);
    child.on('error', (error) => {
      resolvePromise({ command, exitCode: 1, output: `${output}${error.message}`.trim() });
    });
    child.on('close', (code) => {
      resolvePromise({ command, exitCode: code ?? 1, output: output.trim() });
    });
  });
}

async function removeWorktreeSafely(repoRoot: string, wtPath: string): Promise<boolean> {
  const absRoot = resolve(repoRoot);
  const absWt = resolve(wtPath);
  if (absWt === absRoot) return false;
  const res = await runGit(repoRoot, ['worktree', 'remove', '--force', absWt]);
  if (existsSync(absWt)) {
    try {
      rmSync(absWt, { recursive: true, force: true });
    } catch {
      // Best-effort cleanup on Windows if a handle lingers briefly.
    }
  }
  await runGit(repoRoot, ['worktree', 'prune']);
  return res.ok || !existsSync(absWt);
}

/**
 * Owner merge flow (main plan §4.3 rule 6, CA-20):
 * 1. Verifies the task is `done`, not yet merged, and every dependency in `depends_on` is merged.
 * 2. Creates a temporary detached worktree on the main checkout's current branch, merges the task's
 *    branch into it (`--no-ff`), and runs all project checks before touching the main checkout.
 * 3. If checks pass, runs `git merge --no-ff` in `project.root`, writes `merged: <sha>` under the
 *    task file lock, removes the task's worktree when present, and logs a `merge` event.
 * 4. If checks or merge fail, cleans up the temporary worktree and leaves the main checkout and
 *    task file completely untouched.
 */
export async function mergeTask(
  project: Project,
  taskId: string,
  options: MergeTaskOptions = {},
): Promise<MergeTaskResult> {
  const now = options.now ?? new Date();
  const env = options.env ?? process.env;
  const checks = options.checks ?? project.config.checks;

  const state = loadProjectState(project);
  const wanted = taskId.trim().toUpperCase();
  const loaded = state.tasks.find((t) => t.task.id === wanted);
  if (!loaded) {
    return { ok: false, kind: 'not_found', message: `There is no task ${wanted}.` };
  }
  const { task } = loaded;
  if (task.kind === 'epic') {
    return { ok: false, kind: 'refused', message: `${task.id} is an epic and cannot be merged.` };
  }
  if (isMerged(task)) {
    return {
      ok: false,
      kind: 'refused',
      message: `${task.id} is already merged (${task.merged}).`,
    };
  }
  if (task.status !== 'done') {
    return {
      ok: false,
      kind: 'refused',
      message: `Only done tasks can be merged; ${task.id} is ${task.status}.`,
    };
  }

  const byId = new Map(state.tasks.map((t) => [t.task.id, t.task]));
  const unmergedDeps = task.depends_on.filter((depId) => {
    const dep = byId.get(depId);
    return !dep || !isMerged(dep);
  });
  if (unmergedDeps.length > 0) {
    return {
      ok: false,
      kind: 'refused',
      message: `Cannot merge ${task.id} until dependencies are merged: ${unmergedDeps.join(', ')}.`,
    };
  }

  const branch = task.branch?.trim();
  if (!branch) {
    return {
      ok: false,
      kind: 'refused',
      message: `${task.id} has no branch set in front matter.`,
    };
  }

  const headRef = await runGit(project.root, ['rev-parse', '--abbrev-ref', 'HEAD']);
  if (!headRef.ok || !headRef.stdout || headRef.stdout === 'HEAD') {
    return {
      ok: false,
      kind: 'refused',
      message: 'The main checkout must be on a branch (not detached HEAD) to merge.',
    };
  }
  const targetBranch = headRef.stdout;

  const branchCheck = await runGit(project.root, ['rev-parse', '--verify', `refs/heads/${branch}`]);
  if (!branchCheck.ok) {
    return {
      ok: false,
      kind: 'refused',
      message: `Branch "${branch}" was not found in the repository.`,
    };
  }

  const dirtyCheck = await runGit(project.root, ['status', '--porcelain', '--untracked-files=no']);
  if (!dirtyCheck.ok) {
    return {
      ok: false,
      kind: 'refused',
      message: `Could not inspect git status: ${dirtyCheck.stderr || dirtyCheck.stdout}`,
    };
  }
  if (dirtyCheck.stdout.length > 0) {
    return {
      ok: false,
      kind: 'refused',
      message: 'Main checkout has uncommitted changes; commit or stash them before merging.',
    };
  }

  // Verify the merge result and run all project checks in a temporary detached worktree.
  const tempWt = mkdtempSync(join(tmpdir(), 'coop-merge-'));
  const checkResults: CheckRunResult[] = [];
  try {
    const addWt = await runGit(project.root, ['worktree', 'add', '--detach', tempWt, targetBranch]);
    if (!addWt.ok) {
      return {
        ok: false,
        kind: 'refused',
        message: `Could not create temporary verification worktree: ${addWt.stderr || addWt.stdout}`,
      };
    }

    const dryMerge = await runGit(tempWt, [
      'merge',
      '--no-ff',
      '--no-edit',
      '-m',
      `Verify merge of ${branch} (${task.id})`,
      branch,
    ]);
    if (!dryMerge.ok) {
      await runGit(tempWt, ['merge', '--abort']);
      const combined = [dryMerge.stdout, dryMerge.stderr].filter(Boolean).join('\n');
      return {
        ok: false,
        kind: 'conflict',
        message: `Merge conflict merging "${branch}" into "${targetBranch}". Nothing was merged.`,
        output: combined,
      };
    }

    for (const command of checks) {
      const result = await runCheckCommand(command, tempWt, env);
      checkResults.push(result);
      if (result.exitCode !== 0) {
        return {
          ok: false,
          kind: 'checks_failed',
          message: `Check failed ("${command}", exit ${result.exitCode}). Nothing was merged.`,
          failedCheck: command,
          exitCode: result.exitCode,
          output: result.output,
        };
      }
    }
  } finally {
    await removeWorktreeSafely(project.root, tempWt);
  }

  // All checks passed: perform the real --no-ff merge in the main checkout.
  const realMerge = await runGit(project.root, [
    'merge',
    '--no-ff',
    '-m',
    `Merge branch '${branch}' (${task.id})`,
    branch,
  ]);
  if (!realMerge.ok) {
    await runGit(project.root, ['merge', '--abort']);
    const combined = [realMerge.stdout, realMerge.stderr].filter(Boolean).join('\n');
    return {
      ok: false,
      kind: 'conflict',
      message: `git merge --no-ff failed: ${combined || 'unknown error'}`,
      output: combined,
    };
  }

  const shaRes = await runGit(project.root, ['rev-parse', '--short', 'HEAD']);
  const sha = shaRes.stdout || 'merged';

  const all = state.tasks.map((t) => t.task);
  await updateTaskFile(loaded.file, (document, current) => {
    const auth = authorize(current, { type: 'merge', sha }, { kind: 'owner' }, all);
    if (!auth.ok) throw new Error(auth.reason);
    applyChanges(document, auth.changes);
  });

  let worktreeRemoved = false;
  if (task.worktree?.trim()) {
    worktreeRemoved = await removeWorktreeSafely(project.root, task.worktree.trim());
  }

  await appendEvent(eventsLogPath(project.root), {
    at: now.toISOString(),
    type: 'merge',
    actor: 'owner',
    task_id: task.id,
    from: task.status,
    to: task.status,
    note: sha,
  });

  return {
    ok: true,
    id: task.id,
    sha,
    branch,
    checks: checkResults,
    worktreeRemoved,
  };
}
