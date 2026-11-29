import { describe, expect, it } from 'vitest';
import { parseTaskFile } from './parse.js';

const file = (lines: string[]) => ['---', ...lines, '---', '', '# body', ''].join('\n');

const minimal = ['id: CA-01', 'title: Task files', 'status: todo'];

describe('parseTaskFile', () => {
  it('fills defaults for the optional keys', () => {
    const parsed = parseTaskFile(file(minimal));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.task).toMatchObject({
      id: 'CA-01',
      kind: 'task',
      origin: 'owner',
      parent: null,
      depends_on: [],
      blocked_by: [],
      files: [],
      round: 0,
      issue: null,
      merged: null,
    });
  });

  it('reads the new keys of the CooperationAI format', () => {
    const parsed = parseTaskFile(
      file([
        ...minimal,
        'kind: task',
        'parent: CA-E1',
        'origin: agent:claude-code',
        'author: antigravity',
        'author_family: gemini',
        'estimate: 1.5d',
        'round: 1',
        'issue: 12',
      ]),
    );
    expect(parsed.ok && parsed.task).toMatchObject({
      parent: 'CA-E1',
      origin: 'agent:claude-code',
      author_family: 'gemini',
      round: 1,
      issue: 12,
    });
  });

  it('accepts the proposed status and epics', () => {
    const parsed = parseTaskFile(
      file(['id: CA-E1', 'title: Epic', 'status: proposed', 'kind: epic']),
    );
    expect(parsed.ok && parsed.task.kind).toBe('epic');
  });

  it('keeps unknown keys in the task', () => {
    const parsed = parseTaskFile(file([...minimal, 'priority: high']));
    expect(parsed.ok && parsed.task['priority']).toBe('high');
  });

  it('reports a wrong value with its file, line and key', () => {
    const parsed = parseTaskFile(
      file([...minimal, 'origin: someone', 'estimate: two days']),
      'x.md',
    );
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.problems).toEqual([
      {
        file: 'x.md',
        line: 5,
        key: 'origin',
        reason: '"origin" must be owner, agent:<id> or issue:<n>.',
      },
      {
        file: 'x.md',
        line: 6,
        key: 'estimate',
        reason: '"estimate" must be days such as 0.5d or 1d.',
      },
    ]);
  });

  it('reports a missing required key on line 1', () => {
    const parsed = parseTaskFile(file(['id: CA-01', 'title: Task files']), 'x.md');
    expect(!parsed.ok && parsed.problems).toEqual([
      { file: 'x.md', line: 1, key: 'status', reason: '"status" is missing.' },
    ]);
  });

  it('refuses an unknown status', () => {
    const parsed = parseTaskFile(file(['id: CA-01', 'title: T', 'status: merged']));
    expect(!parsed.ok && parsed.problems[0]?.line).toBe(4);
  });

  it('reports a broken front matter as a problem, not an exception', () => {
    const parsed = parseTaskFile('no front matter', 'y.md');
    expect(!parsed.ok && parsed.problems).toEqual([
      { file: 'y.md', line: 1, reason: 'The file must start with a "---" line.' },
    ]);
  });
});

describe('whole numbers', () => {
  it.each([
    ['round: []', 'round'],
    ['round: [1]', 'round'],
    ['issue: [42]', 'issue'],
    ['issue: twelve', 'issue'],
    ['round: -1', 'round'],
    ['round: 1.5', 'round'],
  ])('reports "%s" on its line instead of guessing a number', (line, key) => {
    const parsed = parseTaskFile(file([...minimal, line]), 'x.md');
    expect(!parsed.ok && parsed.problems).toEqual([
      { file: 'x.md', line: 5, key, reason: `"${key}" must be a whole number such as 0 or 12.` },
    ]);
  });

  it('reads digits and keeps empty values empty', () => {
    const parsed = parseTaskFile(file([...minimal, 'round: 2', 'issue:']));
    expect(parsed.ok && [parsed.task.round, parsed.task.issue]).toEqual([2, null]);
  });
});
