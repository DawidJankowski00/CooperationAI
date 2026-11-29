import type { Task } from '../tasks/schema.js';

/**
 * Whether two glob patterns of task `files` can match the same path. Patterns use `/`, `**`
 * (any number of folders, also none), `*` and `?` within one name. The answer errs on the side
 * of "yes" when two wildcards meet inside one name: an overlap is a warning, a miss is a bug.
 * A pattern without wildcards is one path; `src/app` does not cover `src/app/x.ts` — write
 * `src/app/**` for a folder.
 */
export function patternsOverlap(a: string, b: string): boolean {
  const left = segments(a);
  const right = segments(b);
  const memo = new Map<string, boolean>();
  const go = (i: number, j: number): boolean => {
    const key = `${i},${j}`;
    const known = memo.get(key);
    if (known !== undefined) return known;
    let result: boolean;
    if (i === left.length && j === right.length) result = true;
    else if (left[i] === '**') result = go(i + 1, j) || (j < right.length && go(i, j + 1));
    else if (right[j] === '**') result = go(i, j + 1) || (i < left.length && go(i + 1, j));
    else if (i === left.length || j === right.length) result = false;
    else result = namesOverlap(left[i] as string, right[j] as string) && go(i + 1, j + 1);
    memo.set(key, result);
    return result;
  };
  return go(0, 0);
}

function segments(pattern: string): string[] {
  const parts = pattern
    .replaceAll('\\', '/')
    .replace(/^\.\//, '')
    .split('/')
    .filter((part) => part !== '');
  // "a/**/**/b" is the same as "a/**/b".
  return parts.filter((part, i) => !(part === '**' && parts[i - 1] === '**'));
}

const hasWildcard = (name: string) => /[*?]/.test(name);

function nameToRegex(name: string): RegExp {
  const body = name
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replaceAll('*', '[^/]*')
    .replaceAll('?', '[^/]');
  return new RegExp(`^${body}$`);
}

/** Whether two single names (no `/`) can match the same name. */
function namesOverlap(a: string, b: string): boolean {
  if (!hasWildcard(a) && !hasWildcard(b)) return a === b;
  if (!hasWildcard(a)) return nameToRegex(b).test(a);
  if (!hasWildcard(b)) return nameToRegex(a).test(b);
  // Both have wildcards: compare the fixed text before the first and after the last wildcard.
  const head = (s: string) => s.slice(0, s.search(/[*?]/));
  const tail = (s: string) => s.slice(Math.max(s.lastIndexOf('*'), s.lastIndexOf('?')) + 1);
  const [ha, hb, ta, tb] = [head(a), head(b), tail(a), tail(b)];
  return (ha.startsWith(hb) || hb.startsWith(ha)) && (ta.endsWith(tb) || tb.endsWith(ta));
}

export interface FileOverlap {
  a: string;
  b: string;
  /** The pairs of patterns that overlap, `[pattern of a, pattern of b]`. */
  patterns: [string, string][];
}

/** The overlapping `files` patterns of two tasks (empty when they can run at the same time). */
export function taskOverlap(a: Pick<Task, 'files'>, b: Pick<Task, 'files'>): [string, string][] {
  const pairs: [string, string][] = [];
  for (const pa of a.files)
    for (const pb of b.files) if (patternsOverlap(pa, pb)) pairs.push([pa, pb]);
  return pairs;
}

/** Every pair of the given tasks whose files overlap, in file order. */
export function findOverlaps(tasks: readonly Task[]): FileOverlap[] {
  const result: FileOverlap[] = [];
  for (let i = 0; i < tasks.length; i++) {
    for (let j = i + 1; j < tasks.length; j++) {
      const a = tasks[i] as Task;
      const b = tasks[j] as Task;
      const patterns = taskOverlap(a, b);
      if (patterns.length > 0) result.push({ a: a.id, b: b.id, patterns });
    }
  }
  return result;
}
