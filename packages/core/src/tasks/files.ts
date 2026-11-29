import { randomBytes } from 'node:crypto';
import { open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import {
  parseTaskFile,
  validateDocument,
  type ParsedTaskFile,
  type TaskFileProblem,
} from './parse.js';
import type { FrontMatter } from './front-matter.js';
import type { Task } from './schema.js';

/** Writes `text` to a temporary file next to `path`, then renames it over `path`. */
export async function writeFileAtomic(path: string, text: string): Promise<void> {
  const temp = `${path}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  await writeFile(temp, text, 'utf8');
  try {
    // Windows refuses the rename while another process reads the target: retry briefly.
    for (let attempt = 0; ; attempt++) {
      try {
        await rename(temp, path);
        return;
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (attempt >= 20 || (code !== 'EPERM' && code !== 'EACCES' && code !== 'EBUSY'))
          throw error;
        await delay(25);
      }
    }
  } catch (error) {
    await rm(temp, { force: true });
    throw error;
  }
}

export interface LockOptions {
  /** How long to wait for the lock before giving up (ms). */
  timeoutMs?: number;
  /** A lock file older than this is left over from a crashed process and is taken over (ms). */
  staleMs?: number;
}

export class LockTimeoutError extends Error {}

/** Runs `fn` while holding `<path>.lock` (created exclusively; works across processes). */
export async function withFileLock<T>(
  path: string,
  fn: () => Promise<T>,
  { timeoutMs = 10_000, staleMs = 30_000 }: LockOptions = {},
): Promise<T> {
  const lock = `${path}.lock`;
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      const handle = await open(lock, 'wx');
      await handle.writeFile(`${process.pid} ${new Date().toISOString()}\n`);
      await handle.close();
      break;
    } catch (error) {
      // On Windows a lock file that another holder is deleting gives EPERM/EACCES: it is still busy.
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'EEXIST' && code !== 'EPERM' && code !== 'EACCES') throw error;
      const age = await stat(lock).then(
        (s) => Date.now() - s.mtimeMs,
        () => 0,
      );
      if (age > staleMs) {
        await rm(lock, { force: true });
        continue;
      }
      if (Date.now() > deadline) throw new LockTimeoutError(`${lock} is held by another process.`);
      await delay(10 + Math.random() * 20);
    }
  }
  try {
    return await fn();
  } finally {
    await rm(lock, { force: true });
  }
}

export async function readTaskFile(path: string): Promise<ParsedTaskFile> {
  return parseTaskFile(await readFile(path, 'utf8'), path);
}

export class InvalidTaskFileError extends Error {
  constructor(readonly problems: TaskFileProblem[]) {
    super(problems.map((p) => `${p.file}:${p.line} ${p.reason}`).join('\n'));
  }
}

/**
 * Reads, changes and writes a task file under its lock. `change` edits the front matter (and may
 * return a value); the result is validated before anything is written, so an invalid change never
 * reaches the disk.
 */
export async function updateTaskFile<T>(
  path: string,
  change: (document: FrontMatter, task: Task) => T,
  lockOptions?: LockOptions,
): Promise<{ task: Task; result: T }> {
  return withFileLock(
    path,
    async () => {
      const before = await readTaskFile(path);
      if (!before.ok) throw new InvalidTaskFileError(before.problems);
      const result = change(before.document, before.task);
      const after = validateDocument(before.document, path);
      if (!after.ok) throw new InvalidTaskFileError(after.problems);
      await writeFileAtomic(path, after.document.toString());
      return { task: after.task, result };
    },
    lockOptions,
  );
}
