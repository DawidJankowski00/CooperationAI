import { describe, expect, it } from 'vitest';
import { taskSchema } from '../tasks/schema.js';
import { findOverlaps, patternsOverlap, taskOverlap } from './overlaps.js';

describe('patternsOverlap', () => {
  it.each([
    ['packages/core/src/tasks/**', 'packages/core/src/tasks/files.ts'],
    ['packages/core/src/**', 'packages/core/src/graph/**'],
    ['packages/web/src/progress/**', 'packages/web/**/progress/view.tsx'],
    ['**', 'anything/at/all.md'],
    ['docs/quality/**', 'docs/quality'],
    ['tsconfig*.json', 'tsconfig.base.json'],
    ['packages/*/package.json', 'packages/core/package.json'],
    ['apps/web/src/**/signin*', 'apps/web/src/shared/auth/signin-page.tsx'],
    ['src/Jmac.Api/WebApp*', 'src/Jmac.Api/WebApp*.cs'],
    ['vitest.*', 'vitest.config.ts'],
    ['a/**/b/**/c.ts', 'a/x/b/y/z/c.ts'],
    ['.\\packages\\core\\x.ts', 'packages/core/x.ts'],
  ])('%s and %s overlap', (a, b) => {
    expect(patternsOverlap(a, b)).toBe(true);
    expect(patternsOverlap(b, a)).toBe(true);
  });

  it.each([
    ['packages/core/src/tasks/**', 'packages/core/src/graph/**'],
    ['packages/web/src/progress/**', 'packages/server/**'],
    ['tsconfig*.json', 'package.json'],
    ['packages/*/package.json', 'packages/core/src/package.json'],
    ['src/app', 'src/app/x.ts'],
    ['*.md', '*.ts'],
    ['a/**/c.ts', 'a/x/d.ts'],
    ['docs/plans/01-05', 'docs/plans/01-06'],
  ])('%s and %s do not overlap', (a, b) => {
    expect(patternsOverlap(a, b)).toBe(false);
    expect(patternsOverlap(b, a)).toBe(false);
  });
});

describe('task overlaps', () => {
  const task = (id: string, files: string[]) =>
    taskSchema.parse({ id, title: id, status: 'todo', files });

  it('lists the overlapping pattern pairs of two tasks', () => {
    expect(
      taskOverlap(
        task('CA-07', ['packages/web/src/progress/**', 'packages/web/src/i18n/**']),
        task('CA-06', ['packages/web/src/i18n/**']),
      ),
    ).toEqual([['packages/web/src/i18n/**', 'packages/web/src/i18n/**']]);
  });

  it('finds every overlapping pair once', () => {
    const tasks = [
      task('CA-01', ['packages/core/src/tasks/**']),
      task('CA-02', ['packages/core/src/graph/**']),
      task('CA-03', ['packages/core/**']),
      task('CA-04', []),
    ];
    expect(findOverlaps(tasks).map((o) => [o.a, o.b])).toEqual([
      ['CA-01', 'CA-03'],
      ['CA-02', 'CA-03'],
    ]);
  });
});
