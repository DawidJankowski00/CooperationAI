import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { COOP_CONFIG_DIR_ENV, registerProject } from '@cooperationai/core';
import { createServer, type CoopServer } from '../server.js';

/**
 * DoD of CA-31: a small plan runs to 100 % with fake agents. The fake agent reads its role prompt
 * on stdin and does what a real one would do to the task file: the author submits for review, the
 * reviewer sends CA-02 back once and accepts the rest, the author repairs. The test plays the
 * owner: it merges a task once it is `done` (auto-dispatch never merges).
 */

const FAKE_AGENT = String.raw`
import { appendFileSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const prompt = readFileSync(0, 'utf8');
const agent = /You work as \*\*([^*]+)\*\*/.exec(prompt)[1];
const family = /model family \*\*([^*]+)\*\*/.exec(prompt)[1];
const root = /on the project in \x60([^\x60]+)\x60/.exec(prompt)[1];
const taskId = /\*\*([A-Z]+-\d+) —/.exec(prompt)[1];
const role = /Your task: repair/.test(prompt) ? 'repair' : /Your task: review/.test(prompt) ? 'reviewer' : 'author';
const events = process.env.SIM_EVENTS;
const log = (what) => appendFileSync(events, JSON.stringify({ what, agent, family, taskId, role, at: Date.now() }) + '\n');
log('start');
await new Promise((r) => setTimeout(r, 150));
const dir = join(root, '.coop', 'tasks');
const file = join(dir, readdirSync(dir).find((n) => n.startsWith(taskId + '-')));
let text = readFileSync(file, 'utf8');
const set = (key, value) => { text = text.replace(new RegExp('^' + key + ':.*$', 'm'), key + ': ' + value); };
const get = (key) => (new RegExp('^' + key + ': ?(.*)$', 'm').exec(text) ?? [])[1] ?? '';
if (role === 'author') { set('status', 'review'); set('author', agent); set('author_family', family); }
if (role === 'repair') { set('status', 'review'); set('round', String(Number(get('round')) + 1)); }
if (role === 'reviewer') {
  set('reviewer', agent); set('reviewer_family', family);
  set('status', taskId.endsWith('-02') && get('round') === '0' ? 'repair' : 'done');
}
writeFileSync(file, text);
log('end');
`;

let tempRoot: string;
let projectDir: string;
let servers: CoopServer[] = [];

function write(base: string, rel: string, content: string) {
  const full = join(base, rel);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content, 'utf8');
  return full;
}

function task(id: string, fields: Record<string, string>) {
  const front = {
    title: `Task ${id}`,
    status: 'todo',
    estimate: '1d',
    author: '',
    author_family: '',
    reviewer: '',
    reviewer_family: '',
    round: '0',
    merged: '',
    ...fields,
  };
  write(
    projectDir,
    `.coop/tasks/${id}-task.md`,
    [
      '---',
      `id: ${id}`,
      ...Object.entries(front).map(([k, v]) => `${k}: ${v}`),
      '---',
      '',
      `# ${id}`,
      '',
    ].join('\n'),
  );
}

beforeEach(() => {
  servers = [];
  tempRoot = mkdtempSync(join(tmpdir(), 'coop-autodispatch-'));
  projectDir = join(tempRoot, 'demo');
});

afterEach(async () => {
  for (const s of servers) await s.close();
  rmSync(tempRoot, { recursive: true, force: true, maxRetries: 15, retryDelay: 100 });
});

describe('auto-dispatch simulation (CA-31 DoD)', () => {
  it('runs a small plan to 100 % with fake agents: by step, files and family rule, one task per agent', async () => {
    const fakeAgent = write(tempRoot, 'fake-agent.mjs', FAKE_AGENT);
    const events = join(tempRoot, 'events.jsonl');
    writeFileSync(events, '');
    write(
      projectDir,
      '.coop/config.json',
      JSON.stringify({ prefix: 'CA', runs: { maxParallel: 2 } }),
    );
    // CA-01 and CA-03 share files (CA-03 must wait for CA-01); CA-02 and CA-04 depend on others.
    task('CA-01', { files: '[src/a/**]' });
    task('CA-02', { depends_on: '[CA-01]', files: '[src/b/**]' });
    task('CA-03', { files: '[src/a/x.ts]' });
    task('CA-04', { depends_on: '[CA-02, CA-03]', files: '[src/c/**]' });

    const registry = {
      homeDir: join(tempRoot, 'home'),
      env: { [COOP_CONFIG_DIR_ENV]: join(tempRoot, 'config') },
    };
    await registerProject({ id: 'demo', name: 'Demo', path: projectDir }, registry);
    const fake = { command: process.execPath, prependArgs: [fakeAgent] };
    const server = createServer({
      port: 0,
      registry,
      webDistDir: null,
      autoDispatchIntervalMs: 100,
      runs: {
        commandOverrides: { 'claude-code': fake, codex: fake },
        env: { ...process.env, SIM_EVENTS: events },
      },
    });
    servers.push(server);
    const { url, token } = await server.start();
    const put = (body: unknown) =>
      fetch(`${url}/api/v1/projects/demo/settings/auto-dispatch`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json', 'x-coop-token': token },
        body: JSON.stringify(body),
      });

    // Off by default: nothing starts.
    const status0 = (await (await fetch(`${url}/api/v1/projects/demo/auto-dispatch`)).json()) as {
      enabled: boolean;
    };
    expect(status0.enabled).toBe(false);
    await new Promise((r) => setTimeout(r, 300));
    expect(readFileSync(events, 'utf8')).toBe('');

    // Without the token the setting cannot be changed.
    const denied = await fetch(`${url}/api/v1/projects/demo/settings/auto-dispatch`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ enabled: true }),
    });
    expect(denied.status).toBe(401);

    expect((await put({ enabled: true, agents: ['claude-code', 'codex'] })).status).toBe(200);

    // The owner merges every task that reaches done, until all four are merged.
    const tasksDir = join(projectDir, '.coop', 'tasks');
    const deadline = Date.now() + 15_000;
    let sha = 0;
    for (;;) {
      let open = 0;
      for (const name of readdirSync(tasksDir)) {
        const file = join(tasksDir, name);
        const text = readFileSync(file, 'utf8');
        if (/^status: done$/m.test(text) && /^merged: $/m.test(text)) {
          writeFileSync(
            file,
            text.replace(/^merged: $/m, `merged: ${(++sha).toString(16).padStart(7, '0')}`),
          );
        } else if (!/^merged: \S/m.test(text)) open += 1;
      }
      if (open === 0) break;
      if (Date.now() > deadline) throw new Error(`Not finished:\n${readFileSync(events, 'utf8')}`);
      await new Promise((r) => setTimeout(r, 50));
    }

    // 100 %.
    const progress = (await (await fetch(`${url}/api/v1/projects/demo/progress`)).json()) as {
      percent: number;
    };
    expect(progress.percent).toBe(100);

    const log = readFileSync(events, 'utf8')
      .trim()
      .split('\n')
      .map(
        (l) =>
          JSON.parse(l) as {
            what: string;
            agent: string;
            family: string;
            taskId: string;
            role: string;
            at: number;
          },
      );
    const starts = log.filter((e) => e.what === 'start');
    // Every task: author, review; CA-02 also repair and a second review.
    expect(starts.map((e) => `${e.taskId}:${e.role}`).sort()).toEqual(
      [
        'CA-01:author',
        'CA-01:reviewer',
        'CA-02:author',
        'CA-02:repair',
        'CA-02:reviewer',
        'CA-02:reviewer',
        'CA-03:author',
        'CA-03:reviewer',
        'CA-04:author',
        'CA-04:reviewer',
      ].sort(),
    );

    // Family rule: each reviewer is of another family than the task's author.
    for (const review of starts.filter((e) => e.role === 'reviewer')) {
      const author = starts.find((e) => e.taskId === review.taskId && e.role === 'author');
      expect(review.family).not.toBe(author?.family);
    }
    // Repair by the task's own author.
    const repair = starts.find((e) => e.role === 'repair');
    expect(repair?.agent).toBe(
      starts.find((e) => e.taskId === 'CA-02' && e.role === 'author')?.agent,
    );

    // Never two runs at once on one agent, never more than maxParallel at once.
    const open = new Map<string, number>();
    let parallel = 0;
    for (const e of log) {
      const n = open.get(e.agent) ?? 0;
      if (e.what === 'start') {
        expect(n, `${e.agent} started ${e.taskId} while busy`).toBe(0);
        open.set(e.agent, n + 1);
        parallel += 1;
        expect(parallel).toBeLessThanOrEqual(2);
      } else {
        open.set(e.agent, n - 1);
        parallel -= 1;
      }
    }

    // Files and steps: CA-03 (overlaps CA-01) starts only after CA-01's author run ended;
    // CA-02 only after CA-01 was merged, i.e. after its review.
    const at = (taskId: string, role: string, what: string) =>
      log.find((e) => e.taskId === taskId && e.role === role && e.what === what)?.at ?? NaN;
    expect(at('CA-03', 'author', 'start')).toBeGreaterThanOrEqual(at('CA-01', 'author', 'end'));
    expect(at('CA-02', 'author', 'start')).toBeGreaterThanOrEqual(at('CA-01', 'reviewer', 'end'));

    // Pause: with auto-dispatch off, a new ready task does not start.
    expect((await put({ enabled: false })).status).toBe(200);
    task('CA-05', { files: '[src/d/**]' });
    await new Promise((r) => setTimeout(r, 400));
    expect(readFileSync(events, 'utf8')).not.toContain('"CA-05"');
    // Resume starts it at once.
    expect((await put({ enabled: true })).status).toBe(200);
    expect(readFileSync(events, 'utf8').length).toBeGreaterThan(0);
    const until = Date.now() + 5000;
    while (!readFileSync(events, 'utf8').includes('"CA-05"') && Date.now() < until) {
      await new Promise((r) => setTimeout(r, 50));
    }
    expect(readFileSync(events, 'utf8')).toContain('"CA-05"');
  }, 30_000);
});
