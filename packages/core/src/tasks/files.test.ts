import { mkdtemp, readdir, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  InvalidTaskFileError,
  LockTimeoutError,
  readTaskFile,
  updateTaskFile,
  withFileLock,
  writeFileAtomic,
} from './files.js';
import { applyChanges, transition } from './state-machine.js';

const TASK = [
  '---',
  'id: CA-01',
  'title: Task files',
  'status: todo   # note',
  'round: 0',
  '---',
  '',
  '# body',
  '',
].join('\n');

let dir: string;
let path: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'coop-files-'));
  path = join(dir, 'CA-01-task-files.md');
  await writeFile(path, TASK, 'utf8');
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('writeFileAtomic', () => {
  it('replaces the file and leaves no temporary file behind', async () => {
    await writeFileAtomic(path, 'new');
    expect(await readFile(path, 'utf8')).toBe('new');
    expect(await readdir(dir)).toEqual(['CA-01-task-files.md']);
  });
});

describe('withFileLock', () => {
  it('runs one holder at a time', async () => {
    let inside = 0;
    let most = 0;
    await Promise.all(
      Array.from({ length: 10 }, () =>
        withFileLock(path, async () => {
          inside++;
          most = Math.max(most, inside);
          await new Promise((r) => setTimeout(r, 5));
          inside--;
        }),
      ),
    );
    expect(most).toBe(1);
    expect(await readdir(dir)).toEqual(['CA-01-task-files.md']);
  });

  it('gives up after the timeout while another process holds the lock', async () => {
    await writeFile(`${path}.lock`, '999 now');
    await expect(withFileLock(path, async () => 1, { timeoutMs: 50 })).rejects.toBeInstanceOf(
      LockTimeoutError,
    );
  });

  it('takes over a lock left by a crashed process', async () => {
    await writeFile(`${path}.lock`, '999 long ago');
    const old = new Date(Date.now() - 60_000);
    await utimes(`${path}.lock`, old, old);
    expect(await withFileLock(path, async () => 'ran', { timeoutMs: 50 })).toBe('ran');
  });

  it('releases the lock when the work fails', async () => {
    await expect(withFileLock(path, async () => Promise.reject(new Error('boom')))).rejects.toThrow(
      'boom',
    );
    expect(await readdir(dir)).toEqual(['CA-01-task-files.md']);
  });
});

describe('updateTaskFile', () => {
  it('applies a transition and keeps everything else byte for byte', async () => {
    const { task } = await updateTaskFile(path, (doc, current) => {
      const result = transition(
        current,
        { type: 'take' },
        { kind: 'agent', id: 'claude-code', family: 'claude' },
      );
      if (result.ok) applyChanges(doc, result.changes);
    });
    expect(task.status).toBe('in_progress');
    expect(await readFile(path, 'utf8')).toBe(
      TASK.replace('status: todo   # note', 'status: in_progress # note').replace(
        'round: 0\n',
        'round: 0\nauthor: claude-code\nauthor_family: claude\n',
      ),
    );
  });

  it('loses no update when many run at once', async () => {
    await Promise.all(
      Array.from({ length: 25 }, () =>
        updateTaskFile(path, (doc, current) => doc.set('round', current.round + 1)),
      ),
    );
    const after = await readTaskFile(path);
    expect(after.ok && after.task.round).toBe(25);
  });

  it('never writes a change that makes the file invalid', async () => {
    await expect(
      updateTaskFile(path, (doc) => doc.set('status', 'finished')),
    ).rejects.toBeInstanceOf(InvalidTaskFileError);
    expect(await readFile(path, 'utf8')).toBe(TASK);
  });

  it('refuses to change a file that is already invalid, and leaves it as it is', async () => {
    await writeFile(path, 'not a task', 'utf8');
    await expect(updateTaskFile(path, () => undefined)).rejects.toThrow(/must start with/);
    expect(await readFile(path, 'utf8')).toBe('not a task');
  });
});
