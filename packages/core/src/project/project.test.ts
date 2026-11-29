import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { sizingProblems, type NewTaskInput } from './authoring.js';
import { CoopError, findProjectRoot } from './project.js';
import { appendSection, appendToLog } from './workflow.js';

const good: NewTaskInput = {
  title: 'T',
  scope: ['a', 'b', 'c'],
  definitionOfDone: ['tested'],
  dependsOn: [],
  files: ['src/**'],
  estimate: '1.5d',
};

describe('sizingProblems (main plan §4.5)', () => {
  it('accepts a task of 0.5–2 days with 3–7 sub-points, files and a definition of done', () => {
    expect(sizingProblems(good)).toEqual([]);
    expect(sizingProblems({ ...good, estimate: '2d' })).toEqual([]);
  });

  it('refuses above 2 days, and says to split it', () => {
    expect(sizingProblems({ ...good, estimate: '2.5d' })).toEqual([
      'T: 2.5d is too big for one task — split it into tasks of 0.5–1.5 d, or make an epic with subtasks.',
    ]);
  });

  it('lists every missing part', () => {
    expect(
      sizingProblems({
        ...good,
        estimate: 'soon',
        scope: Array(8).fill('x'),
        files: [' '],
        definitionOfDone: [],
      }),
    ).toEqual([
      'T: the estimate is days such as 0.5d or 1d, not "soon".',
      'T: list 3–7 sub-points (scope), not 8.',
      'T: name the files it changes (glob patterns).',
      'T: say how it is checked (definition of done).',
    ]);
  });

  it('an epic needs only a title', () => {
    expect(
      sizingProblems({ ...good, kind: 'epic', scope: [], files: [], definitionOfDone: [] }),
    ).toEqual([]);
  });
});

describe('appendToLog', () => {
  const body =
    '\n# CA-01\n\n## Log (author)\n\n<!-- what was done -->\n\n<!-- Review rounds are appended below by the reviewer -->\n';

  it('puts the text in the Log section, before the review marker, and drops the placeholder', () => {
    expect(appendToLog(body, 'Done.')).toBe(
      '\n# CA-01\n\n## Log (author)\n\nDone.\n\n<!-- Review rounds are appended below by the reviewer -->\n',
    );
  });

  it('adds to what is already logged, keeps CRLF, and creates the section when missing', () => {
    const once = appendToLog(body.replaceAll('\n', '\r\n'), 'First.');
    expect(appendToLog(once, 'Second.')).toContain(
      '## Log (author)\r\n\r\nFirst.\r\n\r\nSecond.\r\n\r\n<!-- Review rounds',
    );
    expect(appendToLog('\n# CA-01\n', 'Done.')).toBe('\n# CA-01\n\n## Log (author)\n\nDone.\n');
  });

  it('appendSection adds a section at the end', () => {
    expect(appendSection('# A\n\n', '## Review round 1 (x, y)\n\nNo findings.')).toBe(
      '# A\n\n## Review round 1 (x, y)\n\nNo findings.\n',
    );
  });
});

describe('findProjectRoot', () => {
  let base: string;
  afterEach(() => rmSync(base, { recursive: true, force: true }));

  it('finds .coop in a parent folder, and the main checkout from a task worktree', () => {
    base = mkdtempSync(join(tmpdir(), 'coop-root-'));
    const main = join(base, 'repo');
    mkdirSync(join(main, '.coop'), { recursive: true });
    mkdirSync(join(main, 'src', 'deep'), { recursive: true });
    const git = (...args: string[]) => execFileSync('git', args, { cwd: main, stdio: 'ignore' });
    git('init', '-q', '-b', 'main');
    git(
      '-c',
      'user.email=t@e.st',
      '-c',
      'user.name=T',
      'commit',
      '-q',
      '--allow-empty',
      '-m',
      'init',
    );
    writeFileSync(join(main, '.coop', 'config.json'), '{}');
    expect(findProjectRoot(join(main, 'src', 'deep'))).toBe(main);
    const worktree = join(base, 'wt');
    git('worktree', 'add', '-q', worktree, '-b', 'feat/x');
    expect(findProjectRoot(worktree)).toBe(main);
  });

  it('says so outside a project', () => {
    base = mkdtempSync(join(tmpdir(), 'coop-root-'));
    expect(() => findProjectRoot(base)).toThrow(CoopError);
  });
});
