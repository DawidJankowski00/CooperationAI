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
import { delimiter, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openProject } from '../project/project.js';
import {
  closeMergedIssues,
  githubRepoUrl,
  ISSUE_SYNC_FILE,
  mergedComment,
  mergedMarker,
  readIssueCloseFailures,
} from './close.js';
import { runGh } from './gh.js';

const dirs: string[] = [];
const temp = (prefix: string) => {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop() as string, { recursive: true, force: true });
});

/**
 * A fake `gh` that keeps the issues in a JSON file and logs every call (never the real gh or
 * GitHub). FAKE_GH_FAIL=comment|close makes that command fail.
 */
const FAKE_GH = `
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
const [cmd, sub, number, ...rest] = process.argv.slice(2);
const stateFile = process.env.FAKE_GH_STATE;
const state = JSON.parse(readFileSync(stateFile, 'utf8'));
appendFileSync(process.env.FAKE_GH_LOG, JSON.stringify([cmd, sub, number, ...rest]) + '\\n');
const issue = state[number];
if (cmd !== 'issue' || !issue) { console.error('no such issue ' + number); process.exit(1); }
if (sub === 'view') { console.log(JSON.stringify(issue)); process.exit(0); }
if (process.env.FAKE_GH_FAIL === sub) { console.error(sub + ' failed: HTTP 502'); process.exit(1); }
if (sub === 'comment') {
  const file = rest[rest.indexOf('--body-file') + 1];
  issue.comments.push({ body: readFileSync(file, 'utf8') });
} else if (sub === 'close') {
  issue.state = 'CLOSED';
}
writeFileSync(stateFile, JSON.stringify(state));
`;

function fakeGh(issues: Record<number, { state: string; comments: { body: string }[] }>) {
  const bin = temp('coop-fake-gh-');
  const script = join(bin, 'fake-gh.mjs');
  writeFileSync(script, FAKE_GH, 'utf8');
  if (process.platform === 'win32') {
    writeFileSync(join(bin, 'gh.cmd'), `@echo off\r\n"${process.execPath}" "${script}" %*\r\n`);
  } else {
    writeFileSync(join(bin, 'gh'), `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`);
    chmodSync(join(bin, 'gh'), 0o755);
  }
  const stateFile = join(bin, 'state.json');
  const log = join(bin, 'calls.log');
  writeFileSync(stateFile, JSON.stringify(issues));
  writeFileSync(log, '');
  const base = process.env['PATH'] ?? process.env['Path'] ?? '';
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: `${bin}${delimiter}${base}`,
    Path: `${bin}${delimiter}${base}`,
    FAKE_GH_STATE: stateFile,
    FAKE_GH_LOG: log,
  };
  return {
    env,
    calls: () =>
      readFileSync(log, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((l) => (JSON.parse(l) as string[]).slice(0, 2).join(' ')),
    issue: (n: number) =>
      (
        JSON.parse(readFileSync(stateFile, 'utf8')) as Record<
          string,
          { state: string; comments: { body: string }[] }
        >
      )[n],
  };
}

/** A git repository with a GitHub origin, one commit, and a merged task for issue 42. */
function project(fields: Record<string, string> = {}, config: Record<string, unknown> = {}) {
  const root = temp('coop-close-');
  const git = (...args: string[]) =>
    execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 't@e.st');
  git('config', 'user.name', 'T');
  git('remote', 'add', 'origin', 'git@github.com:acme/shop.git');
  writeFileSync(join(root, 'a.txt'), 'a\n');
  git('add', '.');
  git('commit', '-qm', 'merge');
  const full = git('rev-parse', 'HEAD');
  mkdirSync(join(root, '.coop', 'tasks'), { recursive: true });
  writeFileSync(join(root, '.coop', 'config.json'), JSON.stringify({ prefix: 'CA', ...config }));
  const front = {
    title: 'Cart',
    status: 'done',
    origin: 'issue:42',
    issue: '42',
    merged: full.slice(0, 7),
    estimate: '1d',
    ...fields,
  };
  writeFileSync(
    join(root, '.coop', 'tasks', 'CA-01-cart.md'),
    [
      '---',
      'id: CA-01',
      ...Object.entries(front).map(([k, v]) => `${k}: ${v}`),
      '---',
      '',
      '# CA-01',
      '',
    ].join('\n'),
  );
  return { root, full };
}

const open42 = () => ({ 42: { state: 'OPEN', comments: [{ body: 'Please add a cart.' }] } });

describe('closeMergedIssues', () => {
  it('comments with the sha and a link, then closes; a second run does nothing (DoD)', async () => {
    const { root, full } = project();
    const gh = fakeGh(open42());
    const p = await openProject(root);
    const first = await closeMergedIssues(p, { env: gh.env });
    expect(first.closed).toEqual([{ issue: 42, taskId: 'CA-01', sha: full }]);
    expect(gh.calls()).toEqual(['issue view', 'issue comment', 'issue close']);
    const comment = gh.issue(42)?.comments[1]?.body ?? '';
    expect(comment).toContain(
      `[\`${full.slice(0, 7)}\`](https://github.com/acme/shop/commit/${full})`,
    );
    expect(comment).toContain('Done in CooperationAI task CA-01');
    expect(comment).toContain(mergedMarker('CA-01'));
    expect(gh.issue(42)?.state).toBe('CLOSED');

    const second = await closeMergedIssues(p, { env: gh.env });
    expect(second.closed).toEqual([]);
    // Closed issues are remembered: the second run does not even ask GitHub.
    expect(gh.calls()).toEqual(['issue view', 'issue comment', 'issue close']);
    expect(gh.issue(42)?.comments).toHaveLength(2);
    expect(readFileSync(join(root, '.coop/events.jsonl'), 'utf8')).toContain('issue #42 commented');
  });

  it('a failed close is shown and retried, without a second comment', async () => {
    const { root } = project();
    const gh = fakeGh(open42());
    const p = await openProject(root);
    const failing = await closeMergedIssues(p, { env: { ...gh.env, FAKE_GH_FAIL: 'close' } });
    expect(failing.failed).toEqual([
      expect.objectContaining({
        issue: 42,
        taskId: 'CA-01',
        reason: expect.stringContaining('HTTP 502'),
      }),
    ]);
    expect(readIssueCloseFailures(root).map((f) => f.issue)).toEqual([42]);

    const retry = await closeMergedIssues(p, { env: gh.env });
    expect(retry.closed.map((c) => c.issue)).toEqual([42]);
    expect(gh.calls()).toEqual([
      'issue view',
      'issue comment',
      'issue close',
      'issue view',
      'issue close',
    ]);
    expect(
      gh.issue(42)?.comments.filter((c) => c.body.includes(mergedMarker('CA-01'))),
    ).toHaveLength(1);
    expect(readIssueCloseFailures(root)).toEqual([]);
  });

  it('leaves an issue closed by hand alone, and remembers it', async () => {
    const { root } = project();
    const gh = fakeGh({ 42: { state: 'CLOSED', comments: [] } });
    const p = await openProject(root);
    const result = await closeMergedIssues(p, { env: gh.env });
    expect(result.alreadyClosed).toEqual([42]);
    expect(gh.calls()).toEqual(['issue view']);
    await closeMergedIssues(p, { env: gh.env });
    expect(gh.calls()).toEqual(['issue view']);
    expect(JSON.parse(readFileSync(join(root, ISSUE_SYNC_FILE), 'utf8')).closed).toEqual([42]);
  });

  it('does nothing with the setting off, for tasks not merged, or without an issue', async () => {
    const gh = fakeGh(open42());
    const off = project({}, { issues: { closeOnMerge: false } });
    expect((await closeMergedIssues(await openProject(off.root), { env: gh.env })).skipped).toMatch(
      /turned off/,
    );
    const notMerged = project({ merged: '', status: 'done' });
    expect(
      (await closeMergedIssues(await openProject(notMerged.root), { env: gh.env })).closed,
    ).toEqual([]);
    const noIssue = project({ issue: '', origin: 'owner' });
    expect(
      (await closeMergedIssues(await openProject(noIssue.root), { env: gh.env })).closed,
    ).toEqual([]);
    expect(gh.calls()).toEqual([]);
  });

  it('never posts a merged: value that is not a commit sha', async () => {
    const { root } = project({ merged: '"see https://evil.example"' });
    const gh = fakeGh(open42());
    const result = await closeMergedIssues(await openProject(root), { env: gh.env });
    expect(result.failed[0]?.reason).toMatch(/is not a commit sha/);
    expect(gh.calls()).toEqual(['issue view']);
    expect(gh.issue(42)?.comments).toHaveLength(1);
  });

  it('reports a missing gh as a failure to retry', async () => {
    const { root } = project();
    const result = await closeMergedIssues(await openProject(root), {
      env: { PATH: temp('coop-empty-bin-'), Path: '' },
    });
    expect(result.failed[0]?.reason).toMatch(/was not found on PATH/);
  });
});

describe('helpers', () => {
  it('GitHub repository links from https and ssh remotes only', () => {
    expect(githubRepoUrl('https://github.com/acme/shop.git')).toBe('https://github.com/acme/shop');
    expect(githubRepoUrl('git@github.com:acme/shop.git')).toBe('https://github.com/acme/shop');
    expect(githubRepoUrl('ssh://git@github.com/acme/shop')).toBe('https://github.com/acme/shop');
    expect(githubRepoUrl('https://gitlab.com/acme/shop.git')).toBeNull();
    expect(githubRepoUrl(null)).toBeNull();
    expect(mergedComment('CA-01', 'abc1234', null)).toContain('merged in `abc1234`');
  });

  it.runIf(process.platform === 'win32')(
    'refuses to pass cmd.exe metacharacters to a gh batch file',
    async () => {
      const gh = fakeGh(open42());
      const marker = join(temp('coop-inject-'), 'PWNED.txt');
      const result = await runGh(tmpdir(), ['issue', 'view', `42" & echo x>"${marker}`], {
        env: gh.env,
      });
      expect(result.ok).toBe(false);
      expect(existsSync(marker)).toBe(false);
      expect(gh.calls()).toEqual([]);
    },
  );
});
