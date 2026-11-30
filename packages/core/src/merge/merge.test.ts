import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { defaultProjectConfig } from '../config/project-config.js';
import { eventsLogPath, readEvents } from '../events/event-log.js';
import type { Project } from '../project/project.js';
import { mergeTask } from './merge.js';

const temps: string[] = [];

function makeTempDir(prefix = 'coop-merge-test-'): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  temps.push(dir);
  return dir;
}

afterEach(() => {
  while (temps.length > 0) {
    const dir = temps.pop() as string;
    rmSync(dir, { recursive: true, force: true });
  }
});

function git(cwd: string, args: readonly string[]): string {
  return execFileSync('git', [...args], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function writeTask(tasksDir: string, id: string, fields: Partial<Record<string, string>>): string {
  const defaults: Record<string, string> = {
    id,
    title: `Task ${id}`,
    area: 'Core',
    kind: 'task',
    parent: '',
    origin: 'owner',
    status: 'done',
    assignee: '',
    author: 'claude-code',
    author_family: 'claude',
    reviewer: 'antigravity',
    reviewer_family: 'gemini',
    depends_on: '[]',
    blocked_by: '[]',
    files: '[src/**]',
    estimate: '0.5d',
    branch: '',
    worktree: '',
    round: '0',
    merged: '',
    issue: '',
    blocked_reason: '',
    ...fields,
  };
  const fm = Object.entries(defaults)
    .map(([k, v]) => (v ? `${k}: ${v}` : `${k}:`))
    .join('\n');
  const file = join(tasksDir, `${id}-task.md`);
  writeFileSync(file, `---\n${fm}\n---\n\n# ${id}\n`, 'utf8');
  return file;
}

function createRepoFixture(checks: string[] = ['node -e "process.exit(0)"']): {
  tempRoot: string;
  repoDir: string;
  wtDir: string;
  project: Project;
} {
  const tempRoot = makeTempDir();
  const repoDir = join(tempRoot, 'repo');
  const wtDir = join(tempRoot, 'wt-CA-02');
  mkdirSync(join(repoDir, '.coop', 'tasks'), { recursive: true });

  git(repoDir, ['init', '-b', 'main']);
  git(repoDir, ['config', 'user.email', 'test@example.com']);
  git(repoDir, ['config', 'user.name', 'Test User']);

  // Exclude .coop locally just like `coop connect`.
  writeFileSync(join(repoDir, '.git', 'info', 'exclude'), '/.coop/\n', 'utf8');

  writeFileSync(join(repoDir, 'README.md'), '# Demo\n', 'utf8');
  git(repoDir, ['add', 'README.md']);
  git(repoDir, ['commit', '-m', 'init']);

  // Create a task worktree with a new feature commit on feat/feature-two.
  git(repoDir, ['worktree', 'add', '-b', 'feat/feature-two', wtDir, 'main']);
  writeFileSync(join(wtDir, 'feature.txt'), 'hello from CA-02\n', 'utf8');
  git(wtDir, ['add', 'feature.txt']);
  git(wtDir, ['commit', '-m', 'feat: add feature.txt']);

  const config = { ...defaultProjectConfig(), checks };
  writeFileSync(join(repoDir, '.coop', 'config.json'), JSON.stringify(config, null, 2), 'utf8');
  writeFileSync(join(repoDir, '.coop', 'plan.md'), '# Plan\n', 'utf8');

  const project: Project = {
    root: repoDir,
    config,
    coopDir: join(repoDir, '.coop'),
    tasksDir: join(repoDir, '.coop', 'tasks'),
    planFile: join(repoDir, '.coop', 'plan.md'),
  };

  return { tempRoot, repoDir, wtDir, project };
}

// Real git merges and worktrees: slow under a full parallel run on Windows.
describe('mergeTask (CA-20)', { timeout: 30_000 }, () => {
  it('merges a done task with --no-ff after checks pass, writes merged sha, removes worktree, and logs event', async () => {
    const { repoDir, wtDir, project } = createRepoFixture([
      "node -e \"const fs = require('node:fs'); if (!fs.existsSync('feature.txt')) process.exit(2);\"",
    ]);
    writeTask(project.tasksDir, 'CA-01', { status: 'done', merged: 'abc1234' });
    const taskFile = writeTask(project.tasksDir, 'CA-02', {
      status: 'done',
      depends_on: '[CA-01]',
      branch: 'feat/feature-two',
      worktree: wtDir,
    });

    const result = await mergeTask(project, 'CA-02', {
      now: new Date('2026-11-30T10:00:00Z'),
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.id).toBe('CA-02');
    expect(result.branch).toBe('feat/feature-two');
    expect(result.worktreeRemoved).toBe(true);
    expect(result.checks).toHaveLength(1);
    expect(result.checks[0]?.exitCode).toBe(0);

    // Main checkout has the merged file and a 2-parent --no-ff merge commit.
    expect(readFileSync(join(repoDir, 'feature.txt'), 'utf8').trim()).toBe('hello from CA-02');
    const parents = git(repoDir, ['rev-list', '--parents', '-n', '1', 'HEAD']).split(' ');
    expect(parents).toHaveLength(3); // commit + 2 parents (--no-ff)
    expect(git(repoDir, ['rev-parse', '--short', 'HEAD'])).toBe(result.sha);

    // Task file has merged: <sha>, worktree is gone, and merge event is logged.
    expect(readFileSync(taskFile, 'utf8')).toContain(`merged: ${result.sha}`);
    expect(existsSync(wtDir)).toBe(false);
    const log = await readEvents(eventsLogPath(repoDir));
    expect(
      log.events.some((e) => e.type === 'merge' && e.task_id === 'CA-02' && e.note === result.sha),
    ).toBe(true);
  });

  it('blocks merge with clear output when a project check fails, leaving main and task untouched (DoD)', async () => {
    const { repoDir, wtDir, project } = createRepoFixture([
      'node -e "console.error(\'UNIT_TEST_FAILED_X\'); process.exit(1)"',
    ]);
    const headBefore = git(repoDir, ['rev-parse', 'HEAD']);
    const taskFile = writeTask(project.tasksDir, 'CA-02', {
      status: 'done',
      branch: 'feat/feature-two',
      worktree: wtDir,
    });

    const result = await mergeTask(project, 'CA-02');

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.kind).toBe('checks_failed');
    expect(result.exitCode).toBe(1);
    expect(result.failedCheck).toContain('UNIT_TEST_FAILED_X');
    expect(result.output).toContain('UNIT_TEST_FAILED_X');
    expect(result.message).toContain('Nothing was merged');

    // Main checkout, task file, and worktree are completely untouched.
    expect(git(repoDir, ['rev-parse', 'HEAD'])).toBe(headBefore);
    expect(existsSync(join(repoDir, 'feature.txt'))).toBe(false);
    expect(readFileSync(taskFile, 'utf8')).toContain('merged:\n');
    expect(existsSync(wtDir)).toBe(true);
  });

  it('refuses merging a done task whose dependency is not merged yet', async () => {
    const { repoDir, wtDir, project } = createRepoFixture();
    const headBefore = git(repoDir, ['rev-parse', 'HEAD']);
    writeTask(project.tasksDir, 'CA-01', { status: 'done', merged: '' });
    writeTask(project.tasksDir, 'CA-02', {
      status: 'done',
      depends_on: '[CA-01]',
      branch: 'feat/feature-two',
      worktree: wtDir,
    });

    const result = await mergeTask(project, 'CA-02');

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.kind).toBe('refused');
    expect(result.message).toContain('CA-01');
    expect(git(repoDir, ['rev-parse', 'HEAD'])).toBe(headBefore);
  });

  it('refuses merging a task that is not done', async () => {
    const { repoDir, wtDir, project } = createRepoFixture();
    const headBefore = git(repoDir, ['rev-parse', 'HEAD']);
    writeTask(project.tasksDir, 'CA-02', {
      status: 'review',
      branch: 'feat/feature-two',
      worktree: wtDir,
    });

    const result = await mergeTask(project, 'CA-02');

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.kind).toBe('refused');
    expect(result.message).toContain('Only done tasks');
    expect(git(repoDir, ['rev-parse', 'HEAD'])).toBe(headBefore);
  });

  it('reports merge conflicts cleanly without touching the main checkout', async () => {
    const { repoDir, wtDir, project } = createRepoFixture();
    // Create a conflicting change to README.md on both branches.
    writeFileSync(join(wtDir, 'README.md'), '# Branch version\n', 'utf8');
    git(wtDir, ['add', 'README.md']);
    git(wtDir, ['commit', '-m', 'branch edit']);

    writeFileSync(join(repoDir, 'README.md'), '# Main version\n', 'utf8');
    git(repoDir, ['add', 'README.md']);
    git(repoDir, ['commit', '-m', 'main edit']);
    const headBefore = git(repoDir, ['rev-parse', 'HEAD']);

    writeTask(project.tasksDir, 'CA-02', {
      status: 'done',
      branch: 'feat/feature-two',
      worktree: wtDir,
    });

    const result = await mergeTask(project, 'CA-02');

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.kind).toBe('conflict');
    expect(result.message).toContain('Merge conflict');
    expect(git(repoDir, ['rev-parse', 'HEAD'])).toBe(headBefore);
    expect(readFileSync(join(repoDir, 'README.md'), 'utf8').trim()).toBe('# Main version');
  });

  it('refuses merging when the main checkout has uncommitted tracked changes', async () => {
    const { repoDir, wtDir, project } = createRepoFixture();
    writeFileSync(join(repoDir, 'README.md'), '# Dirty main\n', 'utf8');
    writeTask(project.tasksDir, 'CA-02', {
      status: 'done',
      branch: 'feat/feature-two',
      worktree: wtDir,
    });

    const result = await mergeTask(project, 'CA-02');

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.kind).toBe('refused');
    expect(result.message).toContain('uncommitted changes');
  });

  it('never deletes a folder named in worktree: that is not a git worktree of this repo', async () => {
    const { tempRoot, project } = createRepoFixture();
    const ownerDocs = join(tempRoot, 'owner-documents');
    mkdirSync(ownerDocs, { recursive: true });
    writeFileSync(join(ownerDocs, 'thesis.docx'), 'precious content', 'utf8');

    writeTask(project.tasksDir, 'CA-02', {
      status: 'done',
      branch: 'feat/feature-two',
      worktree: ownerDocs,
    });

    const result = await mergeTask(project, 'CA-02');

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.worktreeRemoved).toBe(false);
    expect(result.worktreeNote).toContain('not a worktree of this repository');
    expect(existsSync(ownerDocs)).toBe(true);
    expect(readFileSync(join(ownerDocs, 'thesis.docx'), 'utf8')).toBe('precious content');
  });

  it('runs checks with ignored dependencies already installed in the main checkout', async () => {
    const { repoDir, wtDir, project } = createRepoFixture([
      "node -e \"const fs = require('node:fs'); if (!fs.existsSync('node_modules/tool.txt') || !fs.existsSync('feature.txt')) process.exit(2);\"",
    ]);
    // Simulate ignored node_modules present only in main checkout (not in a fresh worktree).
    writeFileSync(join(repoDir, '.gitignore'), 'node_modules/\n', 'utf8');
    git(repoDir, ['add', '.gitignore']);
    git(repoDir, ['commit', '-m', 'ignore node_modules']);
    mkdirSync(join(repoDir, 'node_modules'), { recursive: true });
    writeFileSync(join(repoDir, 'node_modules', 'tool.txt'), 'installed', 'utf8');

    writeTask(project.tasksDir, 'CA-02', {
      status: 'done',
      branch: 'feat/feature-two',
      worktree: wtDir,
    });

    const result = await mergeTask(project, 'CA-02');

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.checks[0]?.exitCode).toBe(0);
    expect(existsSync(join(repoDir, 'feature.txt'))).toBe(true);
  });

  it('allows uncommitted tracked edits inside tasksDir (dogfooding repos) while still blocking other dirty files', async () => {
    const { repoDir, wtDir, project } = createRepoFixture();
    const trackedTasksDir = join(repoDir, 'docs', 'plans', 'tasks');
    mkdirSync(trackedTasksDir, { recursive: true });
    const dogfoodProject: Project = { ...project, tasksDir: trackedTasksDir };
    const taskFile = writeTask(trackedTasksDir, 'CA-02', {
      status: 'review',
      branch: 'feat/feature-two',
      worktree: wtDir,
    });
    git(repoDir, ['add', 'docs/plans/tasks']);
    git(repoDir, ['commit', '-m', 'track tasks']);

    // Simulate uncommitted board edit (status: done) in tracked tasksDir.
    writeTask(trackedTasksDir, 'CA-02', {
      status: 'done',
      branch: 'feat/feature-two',
      worktree: wtDir,
    });

    const result = await mergeTask(dogfoodProject, 'CA-02');

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(readFileSync(taskFile, 'utf8')).toContain(`merged: ${result.sha}`);
  });

  it('never removes another task worktree checked out on a different branch', async () => {
    const { tempRoot, repoDir, project } = createRepoFixture();
    const otherWt = join(tempRoot, 'wt-other');
    git(repoDir, ['worktree', 'add', '-b', 'feat/other', otherWt, 'main']);
    writeFileSync(join(otherWt, 'unfinished.ts'), 'export const wip = true;\n', 'utf8');

    // CA-02 is on feat/feature-two, but its worktree: points at another task's worktree (feat/other).
    writeTask(project.tasksDir, 'CA-02', {
      status: 'done',
      branch: 'feat/feature-two',
      worktree: otherWt,
    });

    const result = await mergeTask(project, 'CA-02');

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.worktreeRemoved).toBe(false);
    expect(result.worktreeNote).toContain('refs/heads/feat/other');
    expect(result.worktreeNote).toContain('refs/heads/feat/feature-two');
    expect(existsSync(otherWt)).toBe(true);
    expect(readFileSync(join(otherWt, 'unfinished.ts'), 'utf8')).toContain('wip = true');
  });

  it('leaves the task worktree untouched instead of forcing away uncommitted changes', async () => {
    const { wtDir, project } = createRepoFixture();
    writeFileSync(join(wtDir, 'scratch.ts'), 'uncommitted work\n', 'utf8');

    writeTask(project.tasksDir, 'CA-02', {
      status: 'done',
      branch: 'feat/feature-two',
      worktree: wtDir,
    });

    const result = await mergeTask(project, 'CA-02');

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.worktreeRemoved).toBe(false);
    expect(result.worktreeNote).toContain('uncommitted changes');
    expect(existsSync(wtDir)).toBe(true);
    expect(readFileSync(join(wtDir, 'scratch.ts'), 'utf8')).toBe('uncommitted work\n');
  });
});
