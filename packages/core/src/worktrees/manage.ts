import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdir, readdir, rm } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { worktreesFolder } from '../config/worktrees.js';
import { appendEvent, eventsLogPath } from '../events/event-log.js';
import { loadProjectState, type LoadedTask, type Project } from '../project/project.js';
import { updateTaskFile } from '../tasks/files.js';
import { isMerged } from '../tasks/schema.js';

const execFileAsync = promisify(execFile);

async function git(
  cwd: string,
  ...args: string[]
): Promise<{ ok: boolean; out: string; err: string }> {
  try {
    const { stdout } = await execFileAsync('git', args, {
      cwd,
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
      windowsHide: true,
    });
    return { ok: true, out: stdout.trimEnd(), err: '' };
  } catch (error) {
    const e = error as { stdout?: string; stderr?: string; message?: string };
    return {
      ok: false,
      out: String(e.stdout ?? ''),
      err: String(e.stderr || e.message || 'git failed').trim(),
    };
  }
}

const keyOf = (path: string) => {
  const abs = resolve(path);
  return process.platform === 'win32' ? abs.toLowerCase() : abs;
};

export interface WorktreeInfo {
  path: string;
  /** `worktree`: known to git; `leftover`: a folder git no longer knows (after a removal). */
  kind: 'worktree' | 'leftover';
  branch: string | null;
  task: { id: string; title: string; status: string; merged: boolean } | null;
  /** Nothing is lost when it is removed. */
  removable: boolean;
  /** Removable and its task is merged (or it is a leftover): "Remove all unused" takes it. */
  unused: boolean;
  /** Why it cannot be removed. */
  reason: string | null;
}

export interface ManageOptions {
  /** The folder chosen on this machine (`readWorktreesDir`), or null. */
  worktreesDir: string | null;
  /** The default folder of this machine: leftovers are looked for there too (CA-47). */
  machineDir?: string | null;
  /** Folders where an agent runs now: never removed or moved. */
  busyPaths?: readonly string[];
  now?: Date;
}

interface GitWorktree {
  path: string;
  branch: string | null;
  head: string | null;
  locked: boolean;
}

/** The secondary worktrees git knows (never the main checkout, which git lists first). */
async function gitWorktrees(root: string): Promise<GitWorktree[]> {
  const res = await git(root, 'worktree', 'list', '--porcelain');
  if (!res.ok) return [];
  const all: GitWorktree[] = [];
  for (const line of res.out.split(/\r?\n/)) {
    const current = all[all.length - 1];
    if (line.startsWith('worktree ')) {
      all.push({ path: resolve(line.slice(9)), branch: null, head: null, locked: false });
    } else if (!current) continue;
    else if (line.startsWith('branch ')) current.branch = line.slice(7).replace('refs/heads/', '');
    else if (line.startsWith('HEAD ')) current.head = line.slice(5);
    else if (line === 'locked' || line.startsWith('locked ')) current.locked = true;
  }
  return all.slice(1).filter((w) => keyOf(w.path) !== keyOf(root));
}

/**
 * The first regular file below `dir` that is not inside a `node_modules` folder. Links and
 * junctions are never followed.
 */
async function firstOwnFile(dir: string): Promise<string | null> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue;
    const path = join(dir, entry.name);
    if (!entry.isDirectory()) return path;
    if (entry.name === 'node_modules') continue;
    const found = await firstOwnFile(path);
    if (found) return found;
  }
  return null;
}

function busyIn(path: string, busy: readonly string[]): boolean {
  const key = keyOf(path);
  return busy.some((b) => {
    const k = keyOf(b);
    return k === key || k.startsWith(`${key}/`) || k.startsWith(`${key}\\`);
  });
}

async function inspect(
  project: Project,
  wt: GitWorktree,
  tasks: readonly LoadedTask[],
  busy: readonly string[],
): Promise<WorktreeInfo> {
  // By the recorded path first; a branch name is the fallback (the folder may have been moved).
  const loaded =
    tasks.find((t) => t.task.worktree && keyOf(t.task.worktree) === keyOf(wt.path)) ??
    tasks.find((t) => wt.branch !== null && t.task.branch === wt.branch);
  const task = loaded
    ? {
        id: loaded.task.id,
        title: loaded.task.title,
        status: loaded.task.status,
        merged: isMerged(loaded.task),
      }
    : null;
  const refused = (reason: string): WorktreeInfo => ({
    path: wt.path,
    kind: 'worktree',
    branch: wt.branch,
    task,
    removable: false,
    unused: false,
    reason,
  });
  if (busyIn(wt.path, busy)) return refused('an agent is running in it');
  if (wt.locked) return refused('it is locked in git (git worktree lock)');
  if (task && !task.merged) return refused(`${task.id} is not merged yet (${task.status})`);
  if (existsSync(wt.path)) {
    const status = await git(wt.path, 'status', '--porcelain');
    if (!status.ok) return refused(`git status failed: ${status.err.split('\n')[0]}`);
    if (status.out) {
      const n = status.out.split(/\r?\n/).length;
      return refused(`it has uncommitted changes (${n} ${n === 1 ? 'file' : 'files'})`);
    }
  }
  // The branch itself is never deleted, so its commits stay. Without a branch they would be lost.
  if (wt.branch === null && wt.head !== null) {
    const kept = await git(project.root, 'merge-base', '--is-ancestor', wt.head, 'HEAD');
    if (!kept.ok) return refused('it has commits that are on no branch');
  }
  return {
    path: wt.path,
    kind: 'worktree',
    branch: wt.branch,
    task,
    removable: true,
    unused: task !== null,
    reason: null,
  };
}

/**
 * The project's worktrees and the leftover folders in its worktree folders (CA-45). `git worktree
 * remove` on Windows leaves the folders of `node_modules` behind, because it does not enter
 * junctions.
 */
export async function listTaskWorktrees(
  project: Project,
  options: ManageOptions,
): Promise<WorktreeInfo[]> {
  const { tasks } = loadProjectState(project);
  const busy = options.busyPaths ?? [];
  const known = await gitWorktrees(project.root);
  const result = await Promise.all(known.map((wt) => inspect(project, wt, tasks, busy)));

  const seen = new Set([keyOf(project.root), ...known.map((w) => keyOf(w.path))]);
  const folders = [
    worktreesFolder(project.root),
    worktreesFolder(project.root, options.worktreesDir),
    worktreesFolder(project.root, options.machineDir),
  ];
  for (const folder of folders) {
    let entries;
    try {
      entries = await readdir(folder, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const path = join(folder, entry.name);
      if (!entry.isDirectory() || seen.has(keyOf(path))) continue;
      seen.add(keyOf(path));
      let own: string | null;
      try {
        own = await firstOwnFile(path);
      } catch (error) {
        own = String(error);
      }
      const reason = busyIn(path, busy)
        ? 'an agent is running in it'
        : own
          ? `git does not know this folder and it has files (${basename(own)})`
          : null;
      result.push({
        path,
        kind: 'leftover',
        branch: null,
        task: null,
        removable: reason === null,
        unused: reason === null,
        reason,
      });
    }
  }
  return result.sort((a, b) => a.path.localeCompare(b.path, 'en', { numeric: true }));
}

/** Deletes a folder; links and junctions are deleted themselves, never what they point to. */
export async function removeFolder(path: string): Promise<void> {
  await rm(path, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

export interface RemoveWorktreesResult {
  removed: string[];
  failed: { path: string; reason: string }[];
}

/**
 * Removes worktrees: the given paths, or every unused one. Each is checked again right before; a
 * path that is not in the list (any other folder on disk) is refused. Branches are kept.
 */
export async function removeTaskWorktrees(
  project: Project,
  target: { paths: readonly string[] } | 'unused',
  options: ManageOptions,
): Promise<RemoveWorktreesResult> {
  const list = await listTaskWorktrees(project, options);
  const wanted =
    target === 'unused' ? list.filter((w) => w.unused).map((w) => w.path) : target.paths;
  const removed: string[] = [];
  const failed: RemoveWorktreesResult['failed'] = [];
  for (const path of wanted) {
    const info = list.find((w) => keyOf(w.path) === keyOf(path));
    if (!info) {
      failed.push({ path, reason: 'it is not a worktree of this project' });
      continue;
    }
    if (!info.removable) {
      failed.push({ path: info.path, reason: info.reason ?? 'it is in use' });
      continue;
    }
    try {
      if (info.kind === 'worktree') {
        // Without --force: git refuses when something changed since the check.
        const res = await git(project.root, 'worktree', 'remove', info.path);
        const left = (await gitWorktrees(project.root)).some(
          (w) => keyOf(w.path) === keyOf(info.path),
        );
        if (left) {
          failed.push({ path: info.path, reason: res.err || 'git kept it' });
          continue;
        }
      }
      if (existsSync(info.path)) await removeFolder(info.path);
      removed.push(info.path);
    } catch (error) {
      failed.push({
        path: info.path,
        reason: `the folder could not be deleted (${(error as NodeJS.ErrnoException).code ?? String(error)}); is it open in an app?`,
      });
    }
  }
  if (removed.length > 0) {
    await appendEvent(eventsLogPath(project.root), {
      at: (options.now ?? new Date()).toISOString(),
      type: 'note',
      actor: 'owner',
      note: `worktrees removed: ${removed.join(', ')}`,
    });
  }
  return { removed, failed };
}

export interface MoveWorktreesResult {
  moved: { from: string; to: string }[];
  failed: { path: string; reason: string }[];
}

/**
 * Moves the worktrees of open tasks into the folder chosen now (CA-45). `git worktree move` cannot
 * cross drives, so the files are copied, git is told the new place, the copy is compared, and only
 * then the old folder is deleted. Uncommitted changes move too. `node_modules` is not copied: its
 * links hold full paths of the old folder, so it is installed again.
 */
export async function moveTaskWorktrees(
  project: Project,
  options: ManageOptions,
): Promise<MoveWorktreesResult> {
  const { tasks } = loadProjectState(project);
  const folder = worktreesFolder(project.root, options.worktreesDir);
  const busy = options.busyPaths ?? [];
  const moved: MoveWorktreesResult['moved'] = [];
  const failed: MoveWorktreesResult['failed'] = [];
  for (const wt of await gitWorktrees(project.root)) {
    const loaded = tasks.find((t) => t.task.worktree && keyOf(t.task.worktree) === keyOf(wt.path));
    // Only worktrees of this project's open tasks; merged ones are for "Remove".
    if (!loaded || isMerged(loaded.task)) continue;
    const from = wt.path;
    const to = join(folder, basename(from));
    if (keyOf(to) === keyOf(from)) continue;
    const refuse = (reason: string) => failed.push({ path: from, reason });
    if (!existsSync(from)) {
      refuse('its folder does not exist');
      continue;
    }
    if (busyIn(from, busy)) {
      refuse('an agent is running in it');
      continue;
    }
    if (wt.locked) {
      refuse('it is locked in git (git worktree lock)');
      continue;
    }
    if (existsSync(to)) {
      refuse(`${to} already exists`);
      continue;
    }
    const before = await git(from, 'status', '--porcelain');
    try {
      if (!before.ok) throw new Error(before.err);
      await mkdir(dirname(to), { recursive: true });
      await cp(from, to, {
        recursive: true,
        verbatimSymlinks: true,
        preserveTimestamps: true,
        errorOnExist: true,
        force: false,
        filter: (source) => basename(source) !== 'node_modules',
      });
      const repaired = await git(project.root, 'worktree', 'repair', to);
      if (!repaired.ok) throw new Error(repaired.err);
      const known = (await gitWorktrees(project.root)).find((w) => keyOf(w.path) === keyOf(to));
      const after = await git(to, 'status', '--porcelain');
      if (known?.head !== wt.head || known.branch !== wt.branch)
        throw new Error('git does not see the copy as the same worktree');
      if (!after.ok || after.out !== before.out)
        throw new Error('the copy differs from the original');
      await updateTaskFile(loaded.file, (document) => document.set('worktree', to));
    } catch (error) {
      // Back to the old place, which was not touched.
      await removeFolder(to).catch(() => undefined);
      await git(project.root, 'worktree', 'repair', from);
      refuse(error instanceof Error ? error.message : String(error));
      continue;
    }
    moved.push({ from, to });
    await removeFolder(from).catch((error: unknown) =>
      refuse(
        `moved, but the old folder could not be deleted (${(error as NodeJS.ErrnoException).code ?? String(error)}); close the apps that use it`,
      ),
    );
  }
  if (moved.length > 0) {
    await appendEvent(eventsLogPath(project.root), {
      at: (options.now ?? new Date()).toISOString(),
      type: 'note',
      actor: 'owner',
      note: `worktrees moved: ${moved.map((m) => `${m.from} -> ${m.to}`).join(', ')}`,
    });
  }
  return { moved, failed };
}
