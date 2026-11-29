import { appendFile, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { appendEvent, eventsLogPath, readEvents } from './event-log.js';

let dir: string;
let logPath: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'coop-events-'));
  logPath = eventsLogPath(dir);
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('appendEvent & readEvents', () => {
  it('returns empty results when events.jsonl does not exist', async () => {
    expect(await readEvents(logPath)).toEqual({ events: [], problems: [] });
  });

  it('appends events without modifying earlier lines and fills timestamps', async () => {
    const first = await appendEvent(logPath, {
      at: '2026-11-29T10:00:00.000Z',
      type: 'status_change',
      actor: 'claude-code',
      actor_family: 'claude',
      task_id: 'CA-01',
      from: 'todo',
      to: 'in_progress',
    });
    const rawAfterFirst = await readFile(logPath, 'utf8');

    const second = await appendEvent(logPath, {
      type: 'status_change',
      actor: 'antigravity',
      actor_family: 'gemini',
      task_id: 'CA-01',
      from: 'review',
      to: 'done',
    });
    const rawAfterSecond = await readFile(logPath, 'utf8');

    expect(rawAfterSecond.startsWith(rawAfterFirst)).toBe(true);
    expect(second.at).toMatch(/^\d{4}-\d{2}-\d{2}T/);

    const read = await readEvents(logPath);
    expect(read.problems).toEqual([]);
    expect(read.events).toEqual([first, second]);
  });

  it('loses no events when many appends run concurrently', async () => {
    await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        appendEvent(logPath, {
          type: 'note',
          actor: 'antigravity',
          note: `msg-${i}`,
        }),
      ),
    );
    const read = await readEvents(logPath);
    expect(read.problems).toEqual([]);
    expect(read.events).toHaveLength(20);
  });

  it('filters by taskId, actor, type, since, and limit', async () => {
    await appendEvent(logPath, {
      at: '2026-11-29T10:00:00.000Z',
      type: 'status_change',
      actor: 'claude-code',
      task_id: 'CA-01',
      from: 'todo',
      to: 'in_progress',
    });
    await appendEvent(logPath, {
      at: '2026-11-29T11:00:00.000Z',
      type: 'note',
      actor: 'owner',
      task_id: 'CA-02',
      note: 'hello',
    });
    await appendEvent(logPath, {
      at: '2026-11-29T12:00:00.000Z',
      type: 'status_change',
      actor: 'antigravity',
      task_id: 'CA-01',
      from: 'review',
      to: 'done',
    });

    expect((await readEvents(logPath, { taskId: 'CA-01' })).events).toHaveLength(2);
    expect((await readEvents(logPath, { actor: 'owner' })).events).toHaveLength(1);
    expect((await readEvents(logPath, { type: 'status_change', limit: 1 })).events[0]?.to).toBe(
      'done',
    );
    expect((await readEvents(logPath, { since: '2026-11-29T11:00:00.000Z' })).events).toHaveLength(
      2,
    );
  });

  it('reports malformed lines in problems while keeping valid events', async () => {
    await appendEvent(logPath, {
      at: '2026-11-29T10:00:00.000Z',
      type: 'note',
      actor: 'owner',
      note: 'before',
    });
    await mkdir(join(dir, '.coop'), { recursive: true });
    await appendFile(logPath, '{ truncated json\n', 'utf8');
    await mkdir(join(dir, '.coop'), { recursive: true });
    await appendFile(logPath, `${JSON.stringify({ at: '2026-11-29T10:01:00.000Z' })}\n`, 'utf8');
    await appendEvent(logPath, {
      at: '2026-11-29T10:02:00.000Z',
      type: 'note',
      actor: 'owner',
      note: 'after',
    });

    const read = await readEvents(logPath);
    expect(read.events.map((e) => e.note)).toEqual(['before', 'after']);
    expect(read.problems).toHaveLength(2);
    expect(read.problems[0]?.line).toBe(2);
    expect(read.problems[1]?.line).toBe(3);
  });

  it('rejects non-ISO timestamps so since comparisons stay sound', async () => {
    await expect(
      appendEvent(logPath, {
        at: '29.11.2026 12:00',
        type: 'note',
        actor: 'owner',
      }),
    ).rejects.toThrow();

    await mkdir(join(dir, '.coop'), { recursive: true });
    await appendFile(
      logPath,
      `${JSON.stringify({ at: '29.11.2026 12:00', type: 'note', actor: 'owner' })}\n`,
      'utf8',
    );
    const read = await readEvents(logPath, { since: '2026-11-29T12:30:00.000Z' });
    expect(read.events).toEqual([]);
    expect(read.problems).toHaveLength(1);
    expect(read.problems[0]?.line).toBe(1);
  });
});
