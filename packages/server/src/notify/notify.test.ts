import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadProjectState, openProject, Presence, whoIsDoingWhat } from '@cooperationai/core';
import { collectAttention } from './attention.js';
import { Notifier } from './notifier.js';
import { inQuietHours, parseClock } from './quiet-hours.js';
import {
  encodePowerShell,
  sendWindowsToast,
  WINDOWS_TOAST_APP_ID,
  windowsToastScript,
} from './toast.js';
import type { Attention } from './attention.js';

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'coop-notify-'));
  mkdirSync(join(root, '.coop', 'tasks'), { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function task(id: string, fields: Record<string, string> = {}) {
  const front = { title: `Task ${id}`, area: 'Core', status: 'todo', estimate: '1d', ...fields };
  writeFileSync(
    join(root, '.coop', 'tasks', `${id}-task.md`),
    [
      '---',
      `id: ${id}`,
      ...Object.entries(front).map(([k, v]) => `${k}: ${v}`),
      '---',
      '',
      `# ${id}`,
    ].join('\n'),
  );
}

async function load() {
  return loadProjectState(await openProject(root));
}

const at = (hh: number, mm = 0) => new Date(2026, 10, 30, hh, mm, 0);

describe('quiet hours', () => {
  it('parses 24-hour clock times only', () => {
    expect(parseClock('07:30')).toBe(450);
    expect(parseClock('24:00')).toBeNull();
    expect(parseClock('7:30')).toBeNull();
    expect(parseClock('noon')).toBeNull();
  });

  it('covers a window inside a day, start included and end excluded', () => {
    const quiet = { start: '12:00', end: '14:00' };
    expect(inQuietHours(at(11, 59), quiet)).toBe(false);
    expect(inQuietHours(at(12, 0), quiet)).toBe(true);
    expect(inQuietHours(at(13, 59), quiet)).toBe(true);
    expect(inQuietHours(at(14, 0), quiet)).toBe(false);
  });

  it('covers a window that wraps midnight', () => {
    const quiet = { start: '22:00', end: '07:00' };
    expect(inQuietHours(at(21, 59), quiet)).toBe(false);
    expect(inQuietHours(at(22, 0), quiet)).toBe(true);
    expect(inQuietHours(at(3, 0), quiet)).toBe(true);
    expect(inQuietHours(at(6, 59), quiet)).toBe(true);
    expect(inQuietHours(at(7, 0), quiet)).toBe(false);
    expect(inQuietHours(at(12, 0), quiet)).toBe(false);
  });

  it('never silences anything for a missing, empty or invalid window', () => {
    expect(inQuietHours(at(3), null)).toBe(false);
    expect(inQuietHours(at(3), undefined)).toBe(false);
    expect(inQuietHours(at(3), { start: '08:00', end: '08:00' })).toBe(false);
    expect(inQuietHours(at(3), { start: '25:00', end: '07:00' })).toBe(false);
    expect(inQuietHours(at(3), { start: '22:00', end: 'morning' })).toBe(false);
  });
});

describe('collectAttention', () => {
  it('lists open questions, tasks to merge, blocked and proposed tasks, and stale agents', async () => {
    writeFileSync(
      join(root, '.coop', 'plan.md'),
      '# Plan\n\n## Open questions\n\n1. **Q1 — which port?**\n2. **Q2 — answered?**\n   Answer: yes\n',
    );
    task('CA-01', { status: 'done', author: 'claude-code', author_family: 'claude' });
    task('CA-02', { status: 'blocked', blocked_reason: 'pick a library' });
    task('CA-03', { status: 'proposed' });
    task('CA-04', { status: 'in_progress', author: 'codex', author_family: 'gpt' });
    task('CA-05');
    const state = await load();

    const presence = new Presence();
    presence.hello({ id: 'codex', tool: 'codex', session: 's', family: 'gpt', model: null }, at(8));
    const agents = whoIsDoingWhat(
      state.tasks.map((t) => t.task),
      presence,
      at(9),
    );

    const items = collectAttention(state, agents);
    expect(items.map((i) => i.key)).toEqual([
      'question:Q1',
      'merge:CA-01',
      'blocked:CA-02',
      'proposed:CA-03',
      'stale:codex:CA-04',
    ]);
    expect(items.find((i) => i.key === 'blocked:CA-02')?.message).toBe('pick a library');
  });

  it('does not report an active agent or a free one as stale', async () => {
    task('CA-04', { status: 'in_progress', author: 'codex', author_family: 'gpt' });
    const state = await load();
    const presence = new Presence();
    presence.hello({ id: 'codex', tool: 'codex', session: 's', family: 'gpt', model: null }, at(9));
    const tasks = state.tasks.map((t) => t.task);
    expect(collectAttention(state, whoIsDoingWhat(tasks, presence, at(9, 10)))).toEqual([]);
    // Said hello long ago but holds nothing: free, nothing to report.
    task('CA-04', { status: 'merged', merged: 'abc1234' });
    const after = await load();
    expect(
      collectAttention(
        after,
        whoIsDoingWhat(
          after.tasks.map((t) => t.task),
          presence,
          at(20),
        ),
      ),
    ).toEqual([]);
  });
});

describe('Notifier', () => {
  const item = (key: string): Attention => ({ key, kind: 'merge', title: key, message: key });

  it('announces an item once while it lasts, and again when it comes back', async () => {
    const sent: string[] = [];
    const notifier = new Notifier({
      send: async (i) => {
        sent.push(i.key);
        return true;
      },
    });
    await notifier.notify([item('a'), item('b')], at(10));
    await notifier.notify([item('a'), item('b'), item('c')], at(10, 1));
    expect(sent).toEqual(['a', 'b', 'c']);
    await notifier.notify([item('b')], at(10, 2));
    await notifier.notify([item('a'), item('b')], at(10, 3));
    expect(sent).toEqual(['a', 'b', 'c', 'a']);
  });

  it('sends nothing in quiet hours and announces the pending items when they end', async () => {
    const sent: string[] = [];
    const notifier = new Notifier({
      send: async (i) => {
        sent.push(i.key);
        return true;
      },
      quietHours: { start: '22:00', end: '07:00' },
    });
    expect(await notifier.notify([item('a')], at(23))).toEqual([]);
    expect(sent).toEqual([]);
    expect((await notifier.notify([item('a')], at(7, 0))).map((i) => i.key)).toEqual(['a']);
    expect(sent).toEqual(['a']);
  });

  it('retries a failed or throwing delivery on the next call', async () => {
    let attempts = 0;
    const notifier = new Notifier({
      send: async () => {
        attempts += 1;
        if (attempts === 1) return false;
        if (attempts === 2) throw new Error('powershell missing');
        return true;
      },
    });
    expect(await notifier.notify([item('a')], at(10))).toEqual([]);
    expect(await notifier.notify([item('a')], at(10, 1))).toEqual([]);
    expect((await notifier.notify([item('a')], at(10, 2))).length).toBe(1);
    expect(await notifier.notify([item('a')], at(10, 3))).toEqual([]);
    expect(attempts).toBe(3);
  });
});

describe('Windows toast', () => {
  it('escapes text from task files for XML and PowerShell', () => {
    const script = windowsToastScript(`Merge <CA-01> & "co"`, `it's $(Remove-Item -Recurse C:\\)`);
    expect(script).toContain('Merge &lt;CA-01&gt; &amp; &quot;co&quot;');
    // The single quote is doubled inside the PowerShell string, and $( ) stays plain text there.
    expect(script).toContain(`it&apos;s $(Remove-Item -Recurse C:\\)`);
    expect(script).toMatch(/LoadXml\('<toast>.*<\/toast>'\)/);
    const loadXml = script.split('\n').find((l) => l.startsWith('$doc.LoadXml')) ?? '';
    expect(loadXml.match(/'/g)).toHaveLength(2); // only the PowerShell string delimiters
    expect(script).toContain(`CreateToastNotifier('${WINDOWS_TOAST_APP_ID}')`);
  });

  it('runs PowerShell with the script encoded, only on Windows', async () => {
    const calls: { file: string; args: string[] }[] = [];
    const run = async (file: string, args: string[]) => {
      calls.push({ file, args });
      return 0;
    };
    expect(await sendWindowsToast('T', 'M', { platform: 'linux', run })).toBe(false);
    expect(calls).toEqual([]);

    expect(await sendWindowsToast('T', 'M', { platform: 'win32', run })).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.file).toBe('powershell.exe');
    const args = calls[0]?.args ?? [];
    expect(args.slice(0, 4)).toEqual([
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
    ]);
    expect(args[args.indexOf('-EncodedCommand') + 1]).toBe(
      encodePowerShell(windowsToastScript('T', 'M')),
    );
  });

  it('reports false when PowerShell fails', async () => {
    expect(await sendWindowsToast('T', 'M', { platform: 'win32', run: async () => 1 })).toBe(false);
  });
});
