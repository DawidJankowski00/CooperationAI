import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { writeProjectConfig } from '@cooperationai/core';
import { createServer, type CoopServer } from '../server.js';

let root: string;
let registryEnv: NodeJS.ProcessEnv;
let server: CoopServer | null = null;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'coop-notify-srv-'));
  mkdirSync(join(root, '.coop', 'tasks'), { recursive: true });
  registryEnv = { COOP_CONFIG_DIR: join(root, '.registry') };
});

afterEach(async () => {
  if (server) {
    await server.close();
    server = null;
  }
  rmSync(root, { recursive: true, force: true });
});

function writeTask(id: string, fields: Record<string, string> = {}) {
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

function decodeEncodedCommand(args: string[]): string {
  const idx = args.indexOf('-EncodedCommand');
  const encoded = idx >= 0 ? args[idx + 1] : '';
  return encoded ? Buffer.from(encoded, 'base64').toString('utf16le') : '';
}

async function waitFor(predicate: () => boolean, timeoutMs = 2000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error(`Timed out after ${timeoutMs}ms waiting for condition`);
}

const at = (hh: number, mm = 0) => new Date(2026, 10, 30, hh, mm, 0);

describe('Server notification wiring (CA-35)', () => {
  it('announces startup items once, and sends one toast when a task file changes', async () => {
    await writeProjectConfig(root, { notifications: { toast: true, quietHours: null } });
    writeTask('CA-01', { status: 'done', author: 'claude-code', author_family: 'claude' });
    writeTask('CA-02', { status: 'todo' });

    const scripts: string[] = [];
    server = createServer({
      port: 0,
      webDistDir: null,
      registry: { env: registryEnv },
      projects: [{ id: 'demo', name: 'Demo', path: root }],
      now: () => at(10, 0),
      notifications: {
        platform: 'win32',
        pollIntervalMs: 0,
        run: async (_file, args) => {
          scripts.push(decodeEncodedCommand(args));
          return 0;
        },
      },
    });
    await server.start();

    // Startup item CA-01 was announced once.
    expect(scripts).toHaveLength(1);
    expect(scripts[0]).toContain('Demo — Merge CA-01');

    // Editing an unrelated todo task does not re-announce CA-01 (no toast storm).
    writeTask('CA-02', { status: 'todo', title: 'Task CA-02 edited' });
    await new Promise((r) => setTimeout(r, 150));
    expect(scripts).toHaveLength(1);

    // Changing CA-02 to done triggers exactly one new toast via the file watcher.
    writeTask('CA-02', { status: 'done', author: 'codex', author_family: 'gpt' });
    await waitFor(() => scripts.length === 2);
    expect(scripts[1]).toContain('Demo — Merge CA-02');
  });

  it('sends no toast during quiet hours until they end', async () => {
    await writeProjectConfig(root, {
      notifications: { toast: true, quietHours: { start: '22:00', end: '07:00' } },
    });
    writeTask('CA-01', { status: 'done', author: 'claude-code', author_family: 'claude' });

    let clock = at(23, 0);
    const scripts: string[] = [];
    server = createServer({
      port: 0,
      webDistDir: null,
      registry: { env: registryEnv },
      projects: [{ id: 'demo', name: 'Demo', path: root }],
      now: () => clock,
      notifications: {
        platform: 'win32',
        pollIntervalMs: 30,
        run: async (_file, args) => {
          scripts.push(decodeEncodedCommand(args));
          return 0;
        },
      },
    });
    await server.start();

    writeTask('CA-02', { status: 'blocked', blocked_reason: 'waiting for decision' });
    await new Promise((r) => setTimeout(r, 150));
    expect(scripts).toEqual([]);

    // Quiet hours end at 07:00 -> timer announces both pending items once.
    clock = at(7, 0);
    await waitFor(() => scripts.length === 2);
    expect(scripts.some((s) => s.includes('Merge CA-01'))).toBe(true);
    expect(scripts.some((s) => s.includes('Decide CA-02'))).toBe(true);
  });

  it('never toasts when notifications.toast is off or on non-Windows', async () => {
    await writeProjectConfig(root, { notifications: { toast: false, quietHours: null } });
    writeTask('CA-01', { status: 'done', author: 'claude-code', author_family: 'claude' });

    const calls: string[] = [];
    server = createServer({
      port: 0,
      webDistDir: null,
      registry: { env: registryEnv },
      projects: [{ id: 'demo', name: 'Demo', path: root }],
      now: () => at(10, 0),
      notifications: {
        platform: 'win32',
        pollIntervalMs: 0,
        run: async (file) => {
          calls.push(file);
          return 0;
        },
      },
    });
    await server.start();
    expect(calls).toEqual([]);
    await server.close();

    // Even with toast: true, non-Windows platforms never invoke PowerShell.
    await writeProjectConfig(root, { notifications: { toast: true, quietHours: null } });
    server = createServer({
      port: 0,
      webDistDir: null,
      registry: { env: registryEnv },
      projects: [{ id: 'demo', name: 'Demo', path: root }],
      now: () => at(10, 0),
      notifications: {
        platform: 'linux',
        pollIntervalMs: 0,
        run: async (file) => {
          calls.push(file);
          return 0;
        },
      },
    });
    await server.start();
    expect(calls).toEqual([]);
  });

  it('notices a claim turning stale on the timer without a file change', async () => {
    await writeProjectConfig(root, { notifications: { toast: true, quietHours: null } });
    writeTask('CA-01', { status: 'in_progress', author: 'codex', author_family: 'gpt' });

    let clock = at(9, 0);
    const scripts: string[] = [];
    server = createServer({
      port: 0,
      webDistDir: null,
      registry: { env: registryEnv },
      projects: [{ id: 'demo', name: 'Demo', path: root }],
      now: () => clock,
      notifications: {
        platform: 'win32',
        pollIntervalMs: 30,
        run: async (_file, args) => {
          scripts.push(decodeEncodedCommand(args));
          return 0;
        },
      },
    });
    const { url, token } = await server.start();

    const hello = await fetch(`${url}/api/v1/projects/demo/agents/hello`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-coop-token': token },
      body: JSON.stringify({ id: 'codex', tool: 'codex', family: 'gpt' }),
    });
    expect(hello.status).toBe(200);
    await new Promise((r) => setTimeout(r, 100));
    expect(scripts).toEqual([]);

    // 35 minutes later with no file changes -> timer notices stale claim.
    clock = at(9, 35);
    await waitFor(() => scripts.length === 1);
    expect(scripts[0]).toContain('codex looks stuck');
  });

  it('never crashes the server when toast delivery throws', async () => {
    await writeProjectConfig(root, { notifications: { toast: true, quietHours: null } });
    writeTask('CA-01', { status: 'done', author: 'claude-code', author_family: 'claude' });

    server = createServer({
      port: 0,
      webDistDir: null,
      registry: { env: registryEnv },
      projects: [{ id: 'demo', name: 'Demo', path: root }],
      now: () => at(10, 0),
      notifications: {
        platform: 'win32',
        pollIntervalMs: 0,
        run: async () => {
          throw new Error('powershell exploded');
        },
      },
    });
    const { url } = await server.start();
    const health = await fetch(`${url}/api/v1/health`);
    expect(health.status).toBe(200);
  });
});
