import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { utimes } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { promisify } from 'node:util';
import { authorize } from '../agents/rules.js';
import { workModePolicy } from '../config/work-mode.js';
import { appendEvent, eventsLogPath } from '../events/event-log.js';
import { loadProjectState, type Project } from '../project/project.js';
import { LockTimeoutError, updateTaskFile, withFileLock } from '../tasks/files.js';
import { isMerged } from '../tasks/schema.js';
import { applyChanges } from '../tasks/state-machine.js';
import { removeFolder } from '../worktrees/manage.js';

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
      worktreeNote?: string;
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
  /**
   * Override check commands (default: `project.config.checks`, or none in a work mode without
   * tests, CA-46).
   */
  checks?: readonly string[];
  /** Who the event log names (default `owner`; auto-merge names itself, CA-46). */
  actor?: string;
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
      windowsHide: true,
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
      windowsHide: true,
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

function normalizePathKey(p: string): string {
  const abs = resolve(p);
  return process.platform === 'win32' ? abs.toLowerCase() : abs;
}

/**
 * Lists all worktree paths registered in git for `repoRoot` (from `git worktree list --porcelain`),
 * mapped to their checked-out branch ref (e.g. `refs/heads/feat/x`), or `null` when detached.
 */
async function listRegisteredWorktrees(repoRoot: string): Promise<Map<string, string | null>> {
  const res = await runGit(repoRoot, ['worktree', 'list', '--porcelain']);
  const map = new Map<string, string | null>();
  if (!res.ok) return map;
  let currentPath: string | null = null;
  for (const line of res.stdout.split(/\r?\n/)) {
    if (line.startsWith('worktree ')) {
      currentPath = normalizePathKey(line.slice('worktree '.length).trim());
      map.set(currentPath, null);
    } else if (line.startsWith('branch ') && currentPath !== null) {
      map.set(currentPath, line.slice('branch '.length).trim());
    } else if (line.trim() === '') {
      currentPath = null;
    }
  }
  return map;
}

/**
 * Removes `wtPath` ONLY if `git worktree list --porcelain` lists it as a secondary worktree of
 * `repoRoot` checked out on `refs/heads/<branch>` (never the main checkout, never another task's
 * worktree, and never an arbitrary folder on disk). Does not pass `--force`, so uncommitted
 * changes in the worktree are preserved and reported instead of discarded.
 */
async function removeRegisteredWorktree(
  repoRoot: string,
  wtPath: string,
  branch: string,
): Promise<{ removed: boolean; note?: string }> {
  const rootKey = normalizePathKey(repoRoot);
  const wtKey = normalizePathKey(wtPath);
  if (wtKey === rootKey) {
    return { removed: false, note: 'worktree left: points to the main checkout' };
  }
  const registered = await listRegisteredWorktrees(repoRoot);
  if (!registered.has(wtKey)) {
    return { removed: false, note: 'worktree left: not a worktree of this repository' };
  }
  const expectedRef = `refs/heads/${branch}`;
  const actualRef = registered.get(wtKey);
  if (actualRef !== expectedRef) {
    return {
      removed: false,
      note: `worktree left: checked out on ${actualRef ?? 'detached HEAD'}, not ${expectedRef}`,
    };
  }
  const absWt = resolve(wtPath);
  const res = await runGit(repoRoot, ['worktree', 'remove', absWt]);
  await runGit(repoRoot, ['worktree', 'prune']);
  if (res.ok || !existsSync(absWt)) {
    // Git for Windows leaves the folders of node_modules behind (it does not enter junctions).
    try {
      if (existsSync(absWt)) await removeFolder(absWt);
    } catch {
      return { removed: true, note: `git removed the worktree, but the folder is left: ${absWt}` };
    }
    return { removed: true };
  }
  return {
    removed: false,
    note: `worktree left: has uncommitted changes or could not be removed (${res.stderr || res.stdout || 'unknown error'})`,
  };
}

/** Returns tracked dirty paths from `git status --porcelain --untracked-files=no`, ignoring `tasksDir`. */
function dirtyTrackedPathsOutsideTasks(
  porcelainStdout: string,
  repoRoot: string,
  tasksDir: string,
): string[] {
  if (!porcelainStdout) return [];
  const relTasks = relative(repoRoot, tasksDir).replaceAll('\\', '/').replace(/\/+$/, '');
  const tasksPrefix = relTasks && !relTasks.startsWith('..') ? `${relTasks}/` : null;
  const dirty: string[] = [];
  for (const line of porcelainStdout.split(/\r?\n/)) {
    const trimmedLine = line.trimEnd();
    if (!trimmedLine) continue;
    const match = /^[ MADRCU?!]{1,2}\s+(.*)$/.exec(trimmedLine);
    const rawPath = (match?.[1] ?? trimmedLine).trim();
    // Handle renames ("old -> new") and quoted paths.
    const pathPart = (rawPath.includes(' -> ') ? rawPath.split(' -> ').pop() : rawPath) ?? '';
    const cleaned = pathPart.replace(/^"|"$/g, '').replaceAll('\\', '/');
    if (tasksPrefix && (cleaned === relTasks || cleaned.startsWith(tasksPrefix))) continue;
    dirty.push(cleaned);
  }
  return dirty;
}

/**
 * Owner merge flow (main plan §4.3 rule 6, CA-20):
 * 1. Verifies the task is `done`, not yet merged, and every dependency in `depends_on` is merged.
 * 2. Stages the merge in `project.root` with `git merge --no-ff --no-commit <branch>` so all
 *    project checks run against the exact merge result with installed dependencies (`node_modules`,
 *    `.venv`, etc.) and with no race gap between check and commit.
 * 3. If conflicts or checks fail, runs `git merge --abort` and leaves the main checkout and task
 *    file untouched.
 * 4. If all checks pass, commits the `--no-ff` merge, writes `merged: <sha>` under the task file
 *    lock, removes `task.worktree` ONLY when `git worktree list --porcelain` confirms it is a
 *    secondary worktree of this repository, and logs a `merge` event.
 */
export async function mergeTask(
  project: Project,
  taskId: string,
  options: MergeTaskOptions = {},
): Promise<MergeTaskResult> {
  const locked = await withMergeLock(project.root, () => mergeUnderLock(project, taskId, options));
  return locked.ok ? locked.value : { ok: false, kind: 'refused', message: locked.message };
}

/**
 * Runs `job` while nothing else merges in the main checkout or runs checks there: the owner's
 * click, an agent handing in under Turbo plus and "run the checks now" may come from different
 * processes. Checks can take minutes, so the lock is kept fresh; a crashed process stops
 * refreshing it and the next one takes it over.
 */
export async function withMergeLock<T>(
  projectRoot: string,
  job: () => Promise<T>,
): Promise<{ ok: true; value: T } | { ok: false; message: string }> {
  const path = join(projectRoot, '.coop', 'merge');
  let started = false;
  try {
    const value = await withFileLock(path, async () => {
      started = true;
      const beat = setInterval(() => {
        const at = new Date();
        void utimes(`${path}.lock`, at, at).catch(() => undefined);
      }, 5_000);
      beat.unref();
      try {
        return await job();
      } finally {
        clearInterval(beat);
      }
    });
    return { ok: true, value };
  } catch (error) {
    if (started || !(error instanceof LockTimeoutError)) throw error;
    return {
      ok: false,
      message:
        'Another merge or a check is running in this project; try again when it has finished.',
    };
  }
}

async function mergeUnderLock(
  project: Project,
  taskId: string,
  options: MergeTaskOptions,
): Promise<MergeTaskResult> {
  const now = options.now ?? new Date();
  const env = options.env ?? process.env;
  const checks =
    options.checks ??
    (workModePolicy(project.config.workMode).tests === 'never' ? [] : project.config.checks);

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
  const dirtyFiles = dirtyTrackedPathsOutsideTasks(
    dirtyCheck.stdout,
    project.root,
    project.tasksDir,
  );
  if (dirtyFiles.length > 0) {
    return {
      ok: false,
      kind: 'refused',
      message: `Main checkout has uncommitted changes (${dirtyFiles.join(', ')}); commit or stash them before merging.`,
    };
  }

  // Stage the --no-ff merge without committing so checks run on the exact merge result with
  // installed dependencies (node_modules, .venv, etc.) and zero race gap before committing.
  const stagedMerge = await runGit(project.root, ['merge', '--no-ff', '--no-commit', branch]);
  if (!stagedMerge.ok) {
    await runGit(project.root, ['merge', '--abort']);
    const combined = [stagedMerge.stdout, stagedMerge.stderr].filter(Boolean).join('\n');
    return {
      ok: false,
      kind: 'conflict',
      message: `Merge conflict merging "${branch}" into "${targetBranch}". Nothing was merged.`,
      output: combined,
    };
  }

  const mergeHead = await runGit(project.root, ['rev-parse', '-q', '--verify', 'MERGE_HEAD']);
  if (!mergeHead.ok) {
    return {
      ok: false,
      kind: 'refused',
      message: `Branch "${branch}" is already up to date with "${targetBranch}"; nothing to merge.`,
    };
  }

  const checkResults: CheckRunResult[] = [];
  for (const command of checks) {
    const result = await runCheckCommand(command, project.root, env);
    checkResults.push(result);
    if (result.exitCode !== 0) {
      await runGit(project.root, ['merge', '--abort']);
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

  const committed = await runGit(project.root, [
    'commit',
    '--no-edit',
    '-m',
    `Merge branch '${branch}' (${task.id})`,
  ]);
  if (!committed.ok) {
    await runGit(project.root, ['merge', '--abort']);
    const combined = [committed.stdout, committed.stderr].filter(Boolean).join('\n');
    return {
      ok: false,
      kind: 'conflict',
      message: `git commit for merge failed: ${combined || 'unknown error'}`,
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
  let worktreeNote: string | undefined;
  if (task.worktree?.trim()) {
    const removed = await removeRegisteredWorktree(project.root, task.worktree.trim(), branch);
    worktreeRemoved = removed.removed;
    worktreeNote = removed.note;
  }

  await appendEvent(eventsLogPath(project.root), {
    at: now.toISOString(),
    type: 'merge',
    actor: options.actor ?? 'owner',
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
    ...(worktreeNote ? { worktreeNote } : {}),
  };
}
