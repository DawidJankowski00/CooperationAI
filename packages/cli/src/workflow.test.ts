import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseTaskFile } from '@cooperationai/core';
import { testProject, type TestProject } from './test-project.js';

let p: TestProject;
afterEach(() => p.remove());

const front = (file: string) => {
  const parsed = parseTaskFile(readFileSync(file, 'utf8'));
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.problems));
  return parsed.task;
};

describe('take → submit → review → done on a git repository', () => {
  let file: string;
  beforeEach(() => {
    p = testProject();
    p.task('CA-01', { status: 'done', merged: 'abc1234' });
    file = p.task(
      'CA-02',
      { depends_on: '[CA-01]', files: '[src/a/**]' },
      '## Scope\n\n- [ ] one\n- [ ] two\n',
    );
  });

  it('runs the whole workflow with the rules of every step', async () => {
    expect(await p.coop('take', 'CA-02', '--as', 'claude-code')).toMatchObject({
      code: 0,
      out: 'CA-02: todo → in_progress (take).\n',
    });
    expect(front(file)).toMatchObject({
      status: 'in_progress',
      author: 'claude-code',
      author_family: 'claude',
    });

    // Another agent cannot hand in someone else's task.
    const notAuthor = await p.coop('submit', 'CA-02', '--as', 'codex');
    expect(notAuthor).toMatchObject({
      code: 1,
      err: 'coop: Only the author (claude-code) can do that.\n',
    });

    expect((await p.coop('submit', 'CA-02', '--as', 'claude-code')).code).toBe(0);
    expect(front(file).status).toBe('review');

    // Antigravity must say which family it runs; running Claude it may not review Claude's work.
    const noFamily = await p.coop('review', 'CA-02', '--as', 'antigravity');
    expect(noFamily.code).toBe(2);
    expect(noFamily.err).toContain('can run several model families');
    const sameFamily = await p.coop('review', 'CA-02', '--as', 'antigravity', '--family', 'claude');
    expect(sameFamily).toMatchObject({
      code: 1,
      err: 'coop: CA-02 was written by a claude model: a model of another family reviews it.\n',
    });

    expect(
      (await p.coop('review', 'CA-02', '--as', 'antigravity', '--family', 'gemini')).code,
    ).toBe(0);
    expect(front(file)).toMatchObject({
      status: 'review',
      reviewer: 'antigravity',
      reviewer_family: 'gemini',
    });

    const verdict = await p.coop(
      'review',
      'CA-02',
      '--verdict',
      'done',
      '--as',
      'antigravity',
      '--family',
      'gemini',
      '--json',
    );
    expect(verdict.code).toBe(0);
    expect(JSON.parse(verdict.out)).toMatchObject({
      id: 'CA-02',
      action: 'review',
      from: 'review',
      to: 'done',
    });
    expect(front(file).status).toBe('done');

    // The body is untouched, every step is in the event log, the progress files follow.
    expect(readFileSync(file, 'utf8')).toContain('## Scope\n\n- [ ] one\n- [ ] two\n');
    const events = readFileSync(join(p.root, '.coop', 'events.jsonl'), 'utf8')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l));
    expect(events.map((e) => [e.actor, e.note, e.from, e.to])).toEqual([
      ['claude-code', 'take', 'todo', 'in_progress'],
      ['claude-code', 'submit', 'in_progress', 'review'],
      ['antigravity', 'take_review', 'review', 'review'],
      ['antigravity', 'review', 'review', 'done'],
    ]);
    expect(readFileSync(join(p.root, '.coop', 'PROGRESS.md'), 'utf8')).toContain(
      'Merge CA-02 — Task CA-02',
    );
  });

  it('a repair round goes back to review once, then round 2 ends in done or blocked', async () => {
    await p.coop('take', 'CA-02', '--as', 'claude-code');
    await p.coop('submit', 'CA-02', '--as', 'claude-code');
    await p.coop('review', 'CA-02', '--as', 'antigravity', '--family', 'gemini');
    expect(
      (
        await p.coop(
          'review',
          'CA-02',
          '--verdict',
          'repair',
          '--as',
          'antigravity',
          '--family',
          'gemini',
        )
      ).code,
    ).toBe(0);
    expect((await p.coop('repair', 'CA-02', '--as', 'claude-code')).code).toBe(0);
    expect(front(file)).toMatchObject({ status: 'review', round: 1 });
    const again = await p.coop(
      'review',
      'CA-02',
      '--verdict',
      'repair',
      '--as',
      'antigravity',
      '--family',
      'gemini',
    );
    expect(again.code).toBe(1);
    expect(
      (
        await p.coop(
          'review',
          'CA-02',
          '--verdict',
          'blocked',
          '--reason',
          'finding 1 open',
          '--as',
          'antigravity',
          '--family',
          'gemini',
        )
      ).code,
    ).toBe(0);
    expect(front(file)).toMatchObject({ status: 'blocked', blocked_reason: 'finding 1 open' });
  });

  it('works from inside a task worktree, where .coop does not exist', async () => {
    const worktree = join(p.root, '..', 'wt-CA-02');
    p.git('worktree', 'add', '-q', worktree, '-b', 'feat/a');
    expect(existsSync(join(worktree, '.coop'))).toBe(false);
    expect((await p.coopIn(worktree, 'take', 'CA-02', '--as', 'claude-code')).code).toBe(0);
    expect(front(file).status).toBe('in_progress');
  });
});

describe('refusals change nothing and say why', () => {
  beforeEach(() => {
    p = testProject();
    p.task('CA-01', {
      status: 'in_progress',
      author: 'codex',
      author_family: 'gpt',
      files: '[src/shared/**]',
    });
    p.task('CA-02', { depends_on: '[CA-01]' });
    p.task('CA-03', { files: '[src/shared/x.ts]' });
    p.task('CA-04', { blocked_by: '[Q1]' });
    p.task('CA-05');
  });

  it('a task that is not ready', async () => {
    expect(await p.coop('take', 'CA-02', '--as', 'claude-code')).toMatchObject({
      code: 1,
      err: 'coop: CA-02 is not ready: it waits for CA-01.\n',
    });
    expect((await p.coop('take', 'CA-04', '--as', 'claude-code')).err).toBe(
      'coop: CA-04 is not ready: it waits for Q1.\n',
    );
  });

  it('files that overlap a task in progress', async () => {
    const result = await p.coop('take', 'CA-03', '--as', 'claude-code');
    expect(result.code).toBe(1);
    expect(result.err).toContain('changes the same files as CA-01, which is in progress');
  });

  it('a second task for a busy agent', async () => {
    expect(await p.coop('take', 'CA-05', '--as', 'codex')).toMatchObject({
      code: 1,
      err: 'coop: codex is already writing CA-01: one task at a time.\n',
    });
  });

  it('unknown task, unknown command, unknown option, missing agent', async () => {
    expect(await p.coop('take', 'CA-99', '--as', 'claude-code')).toMatchObject({
      code: 3,
      err: 'coop: There is no task CA-99.\n',
    });
    expect((await p.coop('fly')).code).toBe(2);
    expect((await p.coop('board', '--colour')).code).toBe(2);
    expect((await p.coop('take', 'CA-05')).err).toContain('--as <agent>');
    expect((await p.coop('take', '--as', 'claude-code')).code).toBe(2);
  });

  it('errors as JSON with --json', async () => {
    const result = await p.coop('take', 'CA-02', '--as', 'claude-code', '--json');
    expect(JSON.parse(result.err)).toEqual({
      error: 'CA-02 is not ready: it waits for CA-01.',
      code: 1,
    });
  });

  it('outside a project', async () => {
    const result = await p.coopIn(join(p.root, '..'), 'board');
    expect(result.code).toBe(3);
    expect(result.err).toContain('No CooperationAI project here');
  });

  it('the files are untouched after refusals', async () => {
    const before = readFileSync(join(p.root, '.coop/tasks/CA-02-task.md'), 'utf8');
    await p.coop('take', 'CA-02', '--as', 'claude-code');
    expect(readFileSync(join(p.root, '.coop/tasks/CA-02-task.md'), 'utf8')).toBe(before);
    expect(existsSync(join(p.root, '.coop', 'events.jsonl'))).toBe(false);
  });
});

describe('owner actions', () => {
  beforeEach(() => {
    p = testProject();
    p.task('CA-01', { status: 'proposed' });
    p.task('CA-02', { status: 'in_progress', author: 'claude-code', author_family: 'claude' });
  });

  it('accept, release, block and unblock', async () => {
    expect((await p.coop('accept', 'CA-01')).code).toBe(0);
    expect((await p.coop('release', 'CA-02')).out).toBe('CA-02: in_progress → todo (release).\n');
    expect((await p.coop('block', 'CA-01')).code).toBe(1);
    expect((await p.coop('block', 'CA-01', '--reason', 'wait for Q1')).code).toBe(0);
    expect((await p.coop('unblock', 'CA-01', '--to', 'todo')).code).toBe(0);
    expect((await p.coop('unblock', 'CA-01', '--to', 'merged')).code).toBe(2);
  });
});

describe('coop mode (CA-46)', () => {
  beforeEach(() => {
    p = testProject();
  });

  it('shows and sets the mode, and refuses an unknown one', async () => {
    expect((await p.coop('mode')).out).toContain('Work mode: Safe (safe)');
    expect((await p.coop('mode', 'turbo-plus')).out).toBe(
      'Work mode: Turbo plus (turbo_plus) — no tests, no reviews, merged as soon as handed in.\n',
    );
    expect(JSON.parse((await p.coop('mode', '--json')).out)).toMatchObject({ mode: 'turbo_plus' });
    const wrong = await p.coop('mode', 'fast');
    expect(wrong.code).toBe(2);
    expect(wrong.err).toContain('safe, no_tests, turbo_auto, turbo, turbo_plus');
    expect((await p.coop('mode')).out).toContain('turbo_plus');
  });

  it('turbo_plus: take, worktree, commit and submit end merged in the main checkout', async () => {
    writeFileSync(join(p.root, '.git', 'info', 'exclude'), '/.coop/\n');
    await p.coop('mode', 'turbo_plus');
    const file = p.task('CA-01');
    await p.coop('take', 'CA-01', '--as', 'claude-code');
    expect((await p.coop('worktree', 'CA-01', '--branch', 'feat/x')).code).toBe(0);
    const wt = front(file).worktree as string;
    writeFileSync(join(wt, 'x.txt'), 'x');
    const early = await p.coop('submit', 'CA-01', '--as', 'claude-code');
    expect(early.code).toBe(1);
    expect(early.err).toContain('commit them on the task');
    p.git('-C', wt, 'add', 'x.txt');
    p.git('-C', wt, 'commit', '-q', '-m', 'feat: x');
    const done = await p.coopIn(wt, 'submit', 'CA-01', '--as', 'claude-code');
    expect(done.out).toMatch(
      /CA-01 was merged into the main checkout as \w+; nothing was pushed\./,
    );
    expect(existsSync(join(p.root, 'x.txt'))).toBe(true);
    expect(front(file).merged).toBeTruthy();
  }, 30_000);
});
