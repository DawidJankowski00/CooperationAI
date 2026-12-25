import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { WorkMode } from '../config/work-mode.js';
import { eventsLogPath, readEvents } from '../events/event-log.js';
import { openProject } from '../project/project.js';
import { applyAction } from '../project/workflow.js';
import { parseTaskFile } from '../tasks/parse.js';
import { autoMergeTasks } from './auto-merge.js';
import { mergeTask } from './merge.js';

let base: string;
let root: string;
const NOW = new Date('2026-12-25T10:00:00Z');
const claude = { kind: 'agent', id: 'claude-code', family: 'claude' } as const;

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();

/** The checks leave a file behind, so a test sees whether they ran. */
function setMode(workMode: WorkMode) {
  const check = `node -e "require('node:fs').writeFileSync('${join(base, 'checks-ran').replaceAll('\\', '/')}','')"`;
  writeFileSync(join(root, '.coop', 'config.json'), JSON.stringify({ workMode, checks: [check] }));
}
const checksRan = () => existsSync(join(base, 'checks-ran'));
const taskFile = (id: string) => join(root, '.coop', 'tasks', `${id}-t.md`);
const front = (id: string) => {
  const parsed = parseTaskFile(readFileSync(taskFile(id), 'utf8'));
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.problems));
  return parsed.task;
};

/** A task being written, with its worktree and one commit on its branch. */
function addTask(id: string, path: string, text: string, fields: Record<string, string> = {}) {
  const wt = join(base, 'wt', id);
  git(root, 'worktree', 'add', '-q', '-b', `feat/${id}`, wt, 'main');
  writeFileSync(join(wt, path), text);
  git(wt, 'add', '-A');
  git(wt, 'commit', '-q', '-m', `feat: ${id}`);
  const all = {
    id,
    title: id,
    status: 'in_progress',
    author: 'claude-code',
    author_family: 'claude',
    branch: `feat/${id}`,
    worktree: wt,
    ...fields,
  };
  const lines = Object.entries(all).map(([k, v]) => `${k}: ${v}`);
  writeFileSync(taskFile(id), `---\n${lines.join('\n')}\n---\n\n# ${id}\n`);
  return wt;
}
async function submit(id: string) {
  const project = await openProject(root, root);
  await applyAction(project, id, { type: 'submit' }, claude, NOW);
  return autoMergeTasks(project, { now: NOW });
}

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'coop-auto-'));
  root = join(base, 'repo');
  mkdirSync(join(root, '.coop', 'tasks'), { recursive: true });
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.email', 'test@example.com');
  git(root, 'config', 'user.name', 'Test');
  writeFileSync(join(root, '.git', 'info', 'exclude'), '/.coop/\n');
  writeFileSync(join(root, 'a.txt'), 'start\n');
  git(root, 'add', 'a.txt');
  git(root, 'commit', '-q', '-m', 'init');
});
afterEach(() => rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

describe('Turbo plus: merged when handed in (CA-46)', { timeout: 30_000 }, () => {
  it('merges the branch without checks, removes the worktree and names itself in the history', async () => {
    setMode('turbo_plus');
    const wt = addTask('CA-01', 'b.txt', 'new\n');
    const report = await submit('CA-01');
    expect(report).toMatchObject({ merged: [{ id: 'CA-01' }], waiting: [] });
    expect(front('CA-01')).toMatchObject({
      status: 'done',
      work_mode: 'turbo_plus',
      merged: report.merged[0]?.sha,
    });
    expect(existsSync(join(root, 'b.txt'))).toBe(true);
    expect(existsSync(wt)).toBe(false);
    expect(checksRan()).toBe(false);
    const { events } = await readEvents(eventsLogPath(root));
    expect(events.map((e) => [e.actor, e.type, e.note])).toEqual([
      ['claude-code', 'status_change', 'submit: no review (turbo_plus)'],
      ['auto-merge', 'merge', report.merged[0]?.sha],
    ]);
  });

  it('refuses a hand-in with uncommitted work: nothing changes', async () => {
    setMode('turbo_plus');
    const wt = addTask('CA-01', 'b.txt', 'new\n');
    writeFileSync(join(wt, 'forgotten.txt'), 'x');
    const before = git(root, 'rev-parse', 'HEAD');
    await expect(submit('CA-01')).rejects.toThrow(/uncommitted changes \(forgotten\.txt\)/);
    expect(front('CA-01').status).toBe('in_progress');
    expect(git(root, 'rev-parse', 'HEAD')).toBe(before);

    // Changed after the hand-in: the merge itself still refuses, and the files stay.
    writeFileSync(
      taskFile('CA-01'),
      readFileSync(taskFile('CA-01'), 'utf8').replace(
        'status: in_progress',
        'status: done\nwork_mode: turbo_plus',
      ),
    );
    const report = await autoMergeTasks(await openProject(root, root), { now: NOW });
    expect(report.merged).toEqual([]);
    expect(report.waiting[0]?.reason).toContain('forgotten.txt');
    expect(existsSync(join(wt, 'forgotten.txt'))).toBe(true);
  });

  it('leaves a conflict to the owner, with a clean main checkout and the reason in the history', async () => {
    setMode('turbo_plus');
    addTask('CA-01', 'a.txt', 'one\n');
    addTask('CA-02', 'a.txt', 'two\n');
    expect((await submit('CA-01')).merged).toHaveLength(1);
    const head = git(root, 'rev-parse', 'HEAD');
    const report = await submit('CA-02');
    expect(report.merged).toEqual([]);
    expect(report.waiting[0]).toMatchObject({ id: 'CA-02' });
    expect(front('CA-02')).toMatchObject({ status: 'done', merged: null });
    expect(git(root, 'rev-parse', 'HEAD')).toBe(head);
    expect(git(root, 'status', '--porcelain')).toBe('');
    const { events } = await readEvents(eventsLogPath(root));
    expect(events.at(-1)).toMatchObject({ actor: 'auto-merge', type: 'note', task_id: 'CA-02' });
    expect(events.at(-1)?.note).toMatch(/^not merged: Merge conflict/);
  });

  it("does not merge over the owner's own changes; the next hand-in brings the waiting one in", async () => {
    setMode('turbo_plus');
    addTask('CA-01', 'b.txt', 'one\n');
    addTask('CA-02', 'c.txt', 'two\n');
    writeFileSync(join(root, 'a.txt'), 'the owner is editing\n');
    expect((await submit('CA-01')).waiting[0]?.reason).toContain('uncommitted changes (a.txt)');
    expect(readFileSync(join(root, 'a.txt'), 'utf8')).toBe('the owner is editing\n');
    git(root, 'commit', '-q', '-am', 'mine');
    expect((await submit('CA-02')).merged.map((m) => m.id)).toEqual(['CA-01', 'CA-02']);
  });

  it('merges only what was handed in under it, never earlier work', async () => {
    setMode('turbo');
    addTask('CA-01', 'b.txt', 'one\n');
    expect(await submit('CA-01')).toEqual({ merged: [], waiting: [] });
    expect(front('CA-01')).toMatchObject({ status: 'done', merged: null });
    setMode('turbo_plus');
    expect(await autoMergeTasks(await openProject(root, root))).toEqual({
      merged: [],
      waiting: [],
    });
  });

  it('stops as soon as the owner leaves the mode, also for a task that still waits', async () => {
    setMode('turbo_plus');
    addTask('CA-01', 'b.txt', 'one\n');
    writeFileSync(join(root, 'a.txt'), 'the owner is editing\n');
    expect((await submit('CA-01')).waiting).toHaveLength(1);
    git(root, 'commit', '-q', '-am', 'mine');
    setMode('safe');
    expect(await autoMergeTasks(await openProject(root, root))).toEqual({
      merged: [],
      waiting: [],
    });
    expect(front('CA-01').merged).toBeNull();
  });

  it('waits for a dependency that is not merged', async () => {
    setMode('turbo_plus');
    // The one that waits comes first in the list, so the order alone cannot make this pass.
    addTask('CA-01', 'b.txt', 'one\n', { depends_on: '[CA-02]' });
    addTask('CA-02', 'c.txt', 'two\n');
    expect(await submit('CA-01')).toEqual({ merged: [], waiting: [] });
    expect((await submit('CA-02')).merged.map((m) => m.id)).toEqual(['CA-02', 'CA-01']);
  });
});

describe('merging by the owner in each mode (CA-46)', { timeout: 30_000 }, () => {
  it.each([
    ['safe', true],
    ['no_tests', false],
    ['turbo_auto', true],
    ['turbo', false],
  ] as const)('%s: the checks run = %s', async (mode, ran) => {
    setMode(mode);
    addTask('CA-01', 'b.txt', 'one\n', { status: 'done' });
    expect((await mergeTask(await openProject(root, root), 'CA-01')).ok).toBe(true);
    expect(checksRan()).toBe(ran);
  });

  it('two merges at once run one after the other', async () => {
    setMode('turbo');
    addTask('CA-01', 'b.txt', 'one\n', { status: 'done' });
    addTask('CA-02', 'c.txt', 'two\n', { status: 'done' });
    const project = await openProject(root, root);
    const results = await Promise.all([mergeTask(project, 'CA-01'), mergeTask(project, 'CA-02')]);
    expect(results.map((r) => r.ok)).toEqual([true, true]);
    expect(existsSync(join(root, 'b.txt')) && existsSync(join(root, 'c.txt'))).toBe(true);
  });
});
