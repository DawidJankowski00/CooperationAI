import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { registerProject } from '../config/registry.js';
import {
  freeBytes,
  readDefaultWorktreesDir,
  readWorktreesDir,
  readWorktreesSetting,
  setDefaultWorktreesDir,
  setWorktreesDir,
  worktreesFolder,
} from '../config/worktrees.js';
import { openProject, type Project } from '../project/project.js';
import {
  listTaskWorktrees,
  moveTaskWorktrees,
  removeTaskWorktrees,
  type WorktreeInfo,
} from './manage.js';

let temp: string;
let root: string;
let wt: string;
let project: Project;

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const write = (path: string, text: string) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text, 'utf8');
};
const taskFile = (id: string) => join(root, '.coop', 'tasks', `${id}-task.md`);
const registry = () => ({ env: { COOP_CONFIG_DIR: join(temp, 'config') } });

/** A task with a real worktree and the links pnpm makes in node_modules. */
function addWorktree(id: string, status: string, merged = ''): string {
  const path = join(wt, id);
  const branch = `feat/${id.toLowerCase()}`;
  git(root, 'worktree', 'add', '--quiet', path, '-b', branch, 'main');
  write(
    taskFile(id),
    `---\nid: ${id}\ntitle: Task ${id}\nstatus: ${status}\nauthor: claude-code\nauthor_family: claude\nbranch: ${branch}\nworktree: ${path}\nmerged: ${merged}\n---\n\n# ${id}\n`,
  );
  mkdirSync(join(path, 'node_modules'));
  symlinkSync(join(temp, 'store'), join(path, 'node_modules', 'dep'), 'junction');
  return path;
}

const byName = (list: WorktreeInfo[], name: string) =>
  list.find((w) => w.path.endsWith(name)) as WorktreeInfo;

beforeEach(async () => {
  temp = realpathSync.native(mkdtempSync(join(tmpdir(), 'coop-manage-wt-')));
  root = join(temp, 'demo');
  wt = join(temp, 'demo-wt');
  write(join(temp, 'store', 'index.js'), 'shared by every project\n');
  write(join(root, '.coop', 'config.json'), JSON.stringify({ prefix: 'CA' }));
  write(join(root, '.gitignore'), 'node_modules\n.env\n.coop\n');
  write(join(root, 'README.md'), '# demo\n');
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.email', 'test@example.com');
  git(root, 'config', 'user.name', 'Test');
  git(root, 'add', '.');
  git(root, 'commit', '-q', '-m', 'init');
  project = await openProject(root);
});
afterEach(() => rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }));

describe('worktree location (CA-45)', () => {
  it('is kept per project in the machine registry; null goes back to the default', async () => {
    await registerProject({ path: root }, registry());
    expect(await readWorktreesDir(root, registry())).toBeNull();
    expect(worktreesFolder(root, null)).toBe(wt);

    const disk = join(temp, 'disk', 'new');
    expect(await setWorktreesDir(root, `  ${disk}  `, registry())).toBe(disk);
    expect(existsSync(disk)).toBe(true);
    expect(await readWorktreesDir(root, registry())).toBe(disk);
    expect(worktreesFolder(root, disk)).toBe(join(disk, 'demo-wt'));
    // Registering again (every "coop connect") keeps it.
    await registerProject({ path: root }, registry());
    expect(await readWorktreesDir(root, registry())).toBe(disk);

    expect(await setWorktreesDir(root, null, registry())).toBeNull();
    expect(await readWorktreesDir(root, registry())).toBeNull();
    expect(await freeBytes(join(disk, 'not', 'there'))).toBeGreaterThan(0);
  });

  it('refuses a relative path, a folder inside the project (through a link too), and a file', async () => {
    await registerProject({ path: root }, registry());
    const refusal = (dir: string) =>
      setWorktreesDir(root, dir, registry()).then(
        () => 'accepted',
        (e: Error) => e.message,
      );
    expect(await refusal('worktrees')).toContain('Give a full path');
    expect(await refusal(join(root, 'wt'))).toContain('inside the project');
    expect(await refusal(root)).toContain('inside the project');
    symlinkSync(root, join(temp, 'link'), 'junction');
    expect(await refusal(join(temp, 'link', 'wt'))).toContain('inside the project');
    write(join(temp, 'file.txt'), 'x');
    expect(await refusal(join(temp, 'file.txt'))).toContain('is a file');
    expect(await readWorktreesDir(root, registry())).toBeNull();
  });

  it('refuses a project that is not connected, and leaves no folder behind', async () => {
    const disk = join(temp, 'disk');
    await expect(setWorktreesDir(root, disk, registry())).rejects.toThrow('coop connect');
    expect(existsSync(disk)).toBe(false);
  });
});

describe('default worktree location of the machine (CA-47)', () => {
  it('is followed by a project without its own folder, not by one with it (DoD)', async () => {
    const other = join(temp, 'other');
    mkdirSync(other);
    await registerProject({ path: root }, registry());
    await registerProject({ path: other }, registry());
    const own = join(temp, 'own');
    await setWorktreesDir(other, own, registry());

    const first = join(temp, 'disk-1');
    expect(await setDefaultWorktreesDir(` ${first} `, registry())).toBe(first);
    expect(existsSync(first)).toBe(true);
    expect(await readDefaultWorktreesDir(registry())).toBe(first);
    expect(await readWorktreesDir(root, registry())).toBe(first);
    expect(await readWorktreesDir(other, registry())).toBe(own);
    expect(await readWorktreesSetting(other, registry())).toEqual({ own, machine: first });

    const second = join(temp, 'disk-2');
    await setDefaultWorktreesDir(second, registry());
    // Connecting a project again keeps the default.
    await registerProject({ path: root }, registry());
    expect(await readWorktreesDir(root, registry())).toBe(second);
    expect(await readWorktreesDir(other, registry())).toBe(own);

    // The own folder cleared: the default, and with none next to the repository.
    await setWorktreesDir(other, null, registry());
    expect(await readWorktreesDir(other, registry())).toBe(second);
    expect(await setDefaultWorktreesDir(null, registry())).toBeNull();
    expect(await readWorktreesDir(other, registry())).toBeNull();
  });

  it('is refused inside a connected project, and not used by one connected later around it', async () => {
    await registerProject({ path: root }, registry());
    const inside = join(root, 'wt');
    await expect(setDefaultWorktreesDir(inside, registry())).rejects.toThrow(
      'inside the project demo',
    );
    await expect(setDefaultWorktreesDir('wt', registry())).rejects.toThrow('Give a full path');
    expect(existsSync(inside)).toBe(false);

    const later = join(temp, 'later');
    const dir = join(later, 'wt');
    await setDefaultWorktreesDir(dir, registry());
    await registerProject({ path: later }, registry());
    expect(await readWorktreesDir(later, registry())).toBeNull();
    expect(await readWorktreesDir(root, registry())).toBe(dir);
  });

  it('finds the leftovers in the default folder after the project got its own', async () => {
    const machineDir = join(temp, 'disk');
    const left = join(machineDir, 'demo-wt', 'CA-09');
    mkdirSync(left, { recursive: true });
    const list = await listTaskWorktrees(project, {
      worktreesDir: join(temp, 'own'),
      machineDir,
    });
    expect(list).toMatchObject([{ path: left, kind: 'leftover', unused: true }]);
  });
});

describe('removing worktrees (CA-45)', () => {
  it('removes all unused ones with their folders, keeps the rest and says why (DoD)', async () => {
    const merged = addWorktree('CA-01', 'done', 'abc1234');
    const open = addWorktree('CA-02', 'in_progress');
    const dirty = addWorktree('CA-03', 'done', 'abc1234');
    write(join(dirty, 'new.txt'), 'not committed\n');
    const busy = addWorktree('CA-04', 'done', 'abc1234');
    // What git leaves on Windows: folders and links only. The other one has the owner's file.
    mkdirSync(join(wt, 'CA-05', 'node_modules'), { recursive: true });
    symlinkSync(join(temp, 'store'), join(wt, 'CA-05', 'node_modules', 'dep'), 'junction');
    write(join(wt, 'CA-06', 'notes', 'mine.txt'), 'keep me\n');
    // A worktree the owner made without a task: only one by one.
    git(root, 'worktree', 'add', '--quiet', join(wt, 'own'), '-b', 'feat/own', 'main');

    const options = { worktreesDir: null, busyPaths: [join(busy, 'packages')] };
    const list = await listTaskWorktrees(project, options);
    expect(list.map((w) => [w.path.split(/[\\/]/).pop(), w.kind, w.unused, w.reason])).toEqual([
      ['CA-01', 'worktree', true, null],
      ['CA-02', 'worktree', false, 'CA-02 is not merged yet (in_progress)'],
      ['CA-03', 'worktree', false, 'it has uncommitted changes (1 file)'],
      ['CA-04', 'worktree', false, 'an agent is running in it'],
      ['CA-05', 'leftover', true, null],
      ['CA-06', 'leftover', false, 'git does not know this folder and it has files (mine.txt)'],
      ['own', 'worktree', false, null],
    ]);
    expect(byName(list, 'own').removable).toBe(true);

    const result = await removeTaskWorktrees(project, 'unused', options);
    expect(result).toEqual({ removed: [merged, join(wt, 'CA-05')], failed: [] });
    expect(existsSync(merged)).toBe(false);
    expect(existsSync(join(wt, 'CA-05'))).toBe(false);
    // The links' target, the other worktrees and the branch are untouched.
    expect(readFileSync(join(temp, 'store', 'index.js'), 'utf8')).toBe('shared by every project\n');
    for (const kept of [open, dirty, busy, join(wt, 'CA-06'), join(wt, 'own')])
      expect(existsSync(kept)).toBe(true);
    expect(git(root, 'branch', '--list', 'feat/ca-01')).toContain('feat/ca-01');
  });

  it('removes one, and refuses kept worktrees, the main checkout and any other folder', async () => {
    addWorktree('CA-02', 'review');
    git(root, 'worktree', 'add', '--quiet', join(wt, 'own'), '-b', 'feat/own', 'main');
    git(root, 'worktree', 'add', '--quiet', '--detach', join(wt, 'loose'), 'main');
    git(join(wt, 'loose'), 'commit', '-q', '--allow-empty', '-m', 'on no branch');
    write(join(temp, 'elsewhere', 'a.txt'), 'x');

    const paths = [
      join(wt, 'own'),
      join(wt, 'CA-02'),
      join(wt, 'loose'),
      root,
      join(temp, 'elsewhere'),
    ];
    const result = await removeTaskWorktrees(project, { paths }, { worktreesDir: null });
    expect(result.removed).toEqual([join(wt, 'own')]);
    expect(result.failed.map((f) => f.reason)).toEqual([
      'CA-02 is not merged yet (review)',
      'it has commits that are on no branch',
      'it is not a worktree of this project',
      'it is not a worktree of this project',
    ]);
    for (const kept of paths.slice(1)) expect(existsSync(kept)).toBe(true);
  });
});

describe('moving worktrees (CA-45)', () => {
  it('moves open ones with uncommitted and ignored files, without node_modules', async () => {
    const from = addWorktree('CA-02', 'in_progress');
    write(join(from, 'README.md'), '# changed\n');
    write(join(from, 'new.txt'), 'untracked\n');
    write(join(from, '.env'), 'KEY=1\n');
    const merged = addWorktree('CA-01', 'done', 'abc1234');
    const disk = join(temp, 'disk');
    const to = join(disk, 'demo-wt', 'CA-02');

    const result = await moveTaskWorktrees(project, { worktreesDir: disk });
    expect(result).toEqual({ moved: [{ from, to }], failed: [] });
    expect(existsSync(from)).toBe(false);
    expect(existsSync(merged)).toBe(true);
    expect(readFileSync(join(to, '.env'), 'utf8')).toBe('KEY=1\n');
    expect(existsSync(join(to, 'node_modules'))).toBe(false);
    expect(git(to, 'status', '--porcelain').split(/\r?\n/).sort()).toEqual(
      ['M README.md', '?? new.txt'].sort(),
    );
    expect(git(to, 'branch', '--show-current')).toBe('feat/ca-02');
    expect(readFileSync(taskFile('CA-02'), 'utf8')).toContain(`worktree: ${to}`);
    expect(existsSync(join(temp, 'store', 'index.js'))).toBe(true);
    // Git works from the new place: commit there, then a second move finds nothing to do.
    git(to, 'commit', '-qam', 'work');
    expect(await moveTaskWorktrees(project, { worktreesDir: disk })).toEqual({
      moved: [],
      failed: [],
    });
  });

  it('leaves a worktree in use, and one whose new folder exists, where they are', async () => {
    const busy = addWorktree('CA-02', 'in_progress');
    const taken = addWorktree('CA-03', 'review');
    const disk = join(temp, 'disk');
    write(join(disk, 'demo-wt', 'CA-03', 'mine.txt'), 'keep me\n');

    const result = await moveTaskWorktrees(project, { worktreesDir: disk, busyPaths: [busy] });
    expect(result.moved).toEqual([]);
    expect(result.failed.map((f) => f.reason)).toEqual([
      'an agent is running in it',
      `${join(disk, 'demo-wt', 'CA-03')} already exists`,
    ]);
    expect(git(busy, 'status', '--porcelain')).toBe('');
    expect(git(taken, 'status', '--porcelain')).toBe('');
    expect(readFileSync(join(disk, 'demo-wt', 'CA-03', 'mine.txt'), 'utf8')).toBe('keep me\n');
    expect(readFileSync(taskFile('CA-03'), 'utf8')).toContain(`worktree: ${taken}`);
  });
});
