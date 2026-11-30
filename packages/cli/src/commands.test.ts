import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { afterEach, describe, expect, it } from 'vitest';
import { openProject, registerProject } from '@cooperationai/core';
import { resolveBundledWebDistDir, startCoopServer, startProgressServer } from './serve.js';
import { NOW, testProject, type TestProject } from './test-project.js';

const here = dirname(fileURLToPath(import.meta.url));

let p: TestProject;
afterEach(() => p.remove());

/** A small plan with every state, used by the snapshot. */
function fixture(): TestProject {
  const project = testProject({ areas: ['Core', 'Web app'] });
  project.task('CA-00', {
    title: 'Monorepo',
    area: 'Core',
    status: 'done',
    merged: 'a1b2c3d',
    estimate: '0.5d',
  });
  project.task('CA-01', {
    title: 'Task files',
    area: 'Core',
    status: 'done',
    author: 'claude-code',
    author_family: 'claude',
    reviewer: 'antigravity',
    reviewer_family: 'gemini',
    depends_on: '[CA-00]',
  });
  project.task(
    'CA-02',
    {
      title: 'Graph',
      area: 'Core',
      status: 'review',
      author: 'claude-code',
      author_family: 'claude',
      depends_on: '[CA-00]',
    },
    '## Scope\n\n- [x] a\n- [x] b\n- [ ] c\n',
  );
  project.task('CA-03', {
    title: 'Agents & <rules>',
    area: 'Core',
    status: 'in_progress',
    author: 'antigravity',
    author_family: 'gemini',
    depends_on: '[CA-00]',
  });
  project.task('CA-04', {
    title: 'Server',
    area: 'Web app',
    depends_on: '[CA-01, CA-02]',
    estimate: '1.5d',
  });
  project.task('CA-05', {
    title: 'About page',
    area: 'Web app',
    depends_on: '[CA-00]',
    blocked_by: '[Q1]',
  });
  project.task('CA-06', { title: 'Docs', status: 'proposed', estimate: '0.5d' });
  project.task('CA-E1', { title: 'Release', kind: 'epic', estimate: '' });
  project.task('CA-07', { title: 'Package', parent: 'CA-E1', depends_on: '[CA-04]' });
  project.write('.coop/plan.md', '# Demo\n\n## Open questions\n\n1. **Q1 — which port?**\n');
  return project;
}

describe('progress', () => {
  it('writes PROGRESS.md and PROGRESS.html that match the snapshots', async () => {
    p = fixture();
    const result = await p.coop('progress');
    expect(result).toMatchObject({
      code: 0,
      out: expect.stringContaining('7 % merged (0.5 of 7 d)'),
    });
    await expect(readFileSync(join(p.root, '.coop', 'PROGRESS.html'), 'utf8')).toMatchFileSnapshot(
      '__snapshots__/PROGRESS.html',
    );
    await expect(readFileSync(join(p.root, '.coop', 'PROGRESS.md'), 'utf8')).toMatchFileSnapshot(
      '__snapshots__/PROGRESS.md',
    );
  });

  it('keeps the hand-written notes between runs', async () => {
    p = fixture();
    await p.coop('progress');
    const md = join(p.root, '.coop', 'PROGRESS.md');
    p.write(
      '.coop/PROGRESS.md',
      readFileSync(md, 'utf8').replace(
        '<!-- notes:start -->\n',
        '<!-- notes:start -->\n- 29.11: port 4747 agreed\n',
      ),
    );
    await p.coop('progress');
    expect(readFileSync(md, 'utf8')).toContain('- 29.11: port 4747 agreed');
    expect(readFileSync(join(p.root, '.coop', 'PROGRESS.html'), 'utf8')).toContain(
      '- 29.11: port 4747 agreed',
    );
  });

  it('escapes task titles in the page', async () => {
    p = fixture();
    await p.coop('progress');
    const html = readFileSync(join(p.root, '.coop', 'PROGRESS.html'), 'utf8');
    expect(html).toContain('Agents &amp; &lt;rules&gt;');
    expect(html).not.toContain('<rules>');
  });
});

describe('board', () => {
  it('lists every task with its state, and READY for what can be taken', async () => {
    p = fixture();
    const { code, out } = await p.coop('board');
    expect(code).toBe(0);
    expect(out.split('\n')[0]).toMatch(
      /^Id\s+State\s+Author\s+Reviewer\s+Round\s+Est\s+Waits\s+Title$/,
    );
    expect(out).toMatch(/CA-05\s+waiting\s+0\s+1d\s+Q1\s+About page/);
    const json = JSON.parse((await p.coop('board', '--json')).out);
    expect(json.tasks.find((t: { id: string }) => t.id === 'CA-04')).toMatchObject({
      state: 'waiting',
      waits: ['CA-01', 'CA-02'],
    });
  });

  it('--mine shows what waits for an agent: a review of another family first', async () => {
    p = fixture();
    expect(
      JSON.parse(
        (await p.coop('board', '--mine', 'antigravity', '--family', 'gemini', '--json')).out,
      ),
    ).toEqual({
      agent: 'antigravity',
      waiting: ['CA-02', 'CA-03'],
      canTake: [],
    });
    expect(JSON.parse((await p.coop('board', '--mine', 'codex', '--json')).out)).toEqual({
      agent: 'codex',
      waiting: ['CA-02'],
      canTake: [],
    });
    expect(JSON.parse((await p.coop('board', '--mine', 'claude-code', '--json')).out)).toEqual({
      agent: 'claude-code',
      waiting: [],
      canTake: [],
    });

    const briefWaiting = await p.coop(
      'board',
      '--mine',
      'antigravity',
      '--family',
      'gemini',
      '--brief',
    );
    expect(briefWaiting.code).toBe(0);
    expect(briefWaiting.out).toContain('waiting for antigravity');
    expect(briefWaiting.out).toContain('- CA-02 [');
    expect(briefWaiting.out).not.toContain('Id  State');

    const briefNone = await p.coop('board', '--mine', 'claude-code', '--brief');
    expect(briefNone.code).toBe(0);
    expect(briefNone.out).toBe('CooperationAI — nothing waits for claude-code.\n');
  });
});

describe('task new', () => {
  it('uses the next free number and the template layout', async () => {
    p = fixture();
    const result = await p.coop(
      'task',
      'new',
      '--title',
      'Łódź: progress view!',
      '--area',
      'Web app',
      '--depends',
      'ca-04',
      '--files',
      'packages/web/**',
      '--estimate',
      '1d',
      '--scope',
      'one; two ;three',
      '--json',
    );
    expect(result.code).toBe(0);
    expect(JSON.parse(result.out)).toMatchObject({ id: 'CA-08', status: 'todo' });
    const files = readdirSync(join(p.root, '.coop', 'tasks'));
    expect(files).toContain('CA-08-lodz-progress-view.md');
    const text = readFileSync(
      join(p.root, '.coop', 'tasks', 'CA-08-lodz-progress-view.md'),
      'utf8',
    );
    expect(text).toContain('depends_on: [CA-04]\n');
    expect(text).toContain('origin: owner\n');
    expect(text).toContain('## Scope\n\n- [ ] one\n- [ ] two\n- [ ] three\n');
  });

  it('refuses a task above 2 days and asks agents for sub-points, files and an estimate', async () => {
    p = fixture();
    expect((await p.coop('task', 'new', '--title', 'Big', '--estimate', '3d')).err).toContain(
      'too big for one task',
    );
    const agent = await p.coop(
      'task',
      'new',
      '--title',
      'Found',
      '--as',
      'claude-code',
      '--estimate',
      '1d',
    );
    expect(agent.code).toBe(1);
    expect(agent.err).toContain('3–7 sub-points');
    expect(agent.err).toContain('definition of done');
    expect((await p.coop('task', 'new', '--title', 'X', '--depends', 'CA-99')).code).toBe(3);
  });

  it('a task an agent creates is proposed when the project wants to approve them', async () => {
    p = fixture();
    p.write(
      '.coop/config.json',
      JSON.stringify({
        prefix: 'CA',
        tasksDir: '.coop/tasks',
        planFile: '.coop/plan.md',
        agentTasks: { requireApproval: true },
      }),
    );
    const result = await p.coop(
      'task',
      'new',
      '--title',
      'Found',
      '--as',
      'claude-code',
      '--estimate',
      '1d',
      '--files',
      'a/**',
      '--scope',
      'a;b;c',
      '--done',
      'unit test passes',
      '--json',
    );
    expect(JSON.parse(result.out)).toMatchObject({ id: 'CA-08', status: 'proposed' });
    expect(readFileSync(JSON.parse(result.out).file, 'utf8')).toContain(
      'origin: agent:claude-code\n',
    );
  });

  it('epics get their own numbers', async () => {
    p = fixture();
    expect(
      JSON.parse((await p.coop('task', 'new', '--title', 'Phase 2', '--epic', '--json')).out),
    ).toMatchObject({ id: 'CA-E2' });
  });
});

describe('ask', () => {
  it('adds the next question to the questions section, and tasks can wait for it', async () => {
    p = fixture();
    const result = await p.coop('ask', 'Which', 'licence?', '--as', 'claude-code', '--json');
    expect(JSON.parse(result.out)).toEqual({ id: 'Q2', text: 'Which licence?' });
    expect(readFileSync(join(p.root, '.coop', 'plan.md'), 'utf8')).toBe(
      '# Demo\n\n## Open questions\n\n1. **Q1 — which port?**\n2. **Q2 — Which licence?** (asked by claude-code)\n',
    );
  });

  it('creates the section when the plan has none', async () => {
    p = testProject();
    await p.coop('ask', 'First?');
    expect(readFileSync(join(p.root, '.coop', 'plan.md'), 'utf8')).toBe(
      '## Open questions (owner)\n\n1. **Q1 — First?**\n',
    );
  });
});

describe('serve', () => {
  const get = (url: string, host?: string) =>
    new Promise<{ status: number; body: string }>((resolve, reject) => {
      const u = new URL(url);
      request(
        { host: u.hostname, port: u.port, path: u.pathname, headers: host ? { host } : {} },
        (res) => {
          let body = '';
          res.on('data', (c: Buffer) => (body += c.toString()));
          res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
        },
      )
        .on('error', reject)
        .end();
    });

  it('shows the progress page on 127.0.0.1 and refuses other hosts', async () => {
    p = fixture();
    const { server, url } = await startProgressServer(await openProject(p.root), 0, () => NOW);
    try {
      expect(url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/);
      const page = await get(url);
      expect(page.status).toBe(200);
      expect(page.body).toContain('<meta http-equiv="refresh" content="60">');
      expect((await get(url, 'evil.example:80')).status).toBe(403);
      expect((await get(`${url}nope`)).status).toBe(404);
    } finally {
      server.close();
    }
  });

  it('resolves bundled web/index.html first and serves the full app + API (CA-22)', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'coop-bundle-'));
    try {
      const fakeDist = join(tmp, 'pkg', 'dist');
      const fakeWeb = join(fakeDist, 'web');
      mkdirSync(fakeWeb, { recursive: true });
      writeFileSync(
        join(fakeWeb, 'index.html'),
        '<!doctype html><html><head><title>CooperationAI</title></head><body>ok</body></html>',
      );
      expect(resolveBundledWebDistDir(fakeDist)).toBe(fakeWeb);
      expect(resolveBundledWebDistDir(join(tmp, 'empty'))).toBeNull();

      p = fixture();
      const env = { COOP_CONFIG_DIR: join(tmp, 'registry') };
      const { server, url } = await startCoopServer({
        project: await openProject(p.root),
        port: 0,
        env,
        now: () => NOW,
        webDistDir: fakeWeb,
      });
      try {
        const html = await get(`${url}/`);
        expect(html.status).toBe(200);
        expect(html.body).toContain('<meta name="coop-token"');
        expect(html.body).toContain('<title>CooperationAI</title>');

        const projects = await get(`${url}/api/v1/projects`);
        expect(projects.status).toBe(200);
        expect(projects.body).toContain(p.root.split(/[/\\]/).pop() ?? '');

        expect((await get(`${url}/`, 'evil.example:80')).status).toBe(403);
      } finally {
        await server.close();
      }
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('does not hide or duplicate a registered project when two projects share a folder name (CA-22)', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'coop-same-name-'));
    try {
      const regEnv = { COOP_CONFIG_DIR: join(tmp, 'registry') };
      const first = join(tmp, 'a', 'app');
      const second = join(tmp, 'b', 'app');
      const third = join(tmp, 'c', 'app');
      for (const dir of [first, second, third]) {
        mkdirSync(join(dir, '.coop', 'tasks'), { recursive: true });
      }
      await registerProject({ path: first, name: 'app' }, { env: regEnv });
      await registerProject({ path: second, name: 'app' }, { env: regEnv });
      p = fixture();

      // Serving inside `b/app` (registered as `app-2`) keeps `app` pointing to `a/app`.
      const srv1 = await startCoopServer({
        project: await openProject(second),
        port: 0,
        env: regEnv,
        now: () => NOW,
        webDistDir: null,
      });
      try {
        const list = JSON.parse((await get(`${srv1.url}/api/v1/projects`)).body) as {
          id: string;
        }[];
        expect(list.map((x) => x.id)).toEqual(['app', 'app-2']);
        const about1 = JSON.parse((await get(`${srv1.url}/api/v1/projects/app/about`)).body) as {
          path: string;
        };
        const about2 = JSON.parse((await get(`${srv1.url}/api/v1/projects/app-2/about`)).body) as {
          path: string;
        };
        expect(about1.path.toLowerCase()).toBe(first.toLowerCase());
        expect(about2.path.toLowerCase()).toBe(second.toLowerCase());
      } finally {
        await srv1.server.close();
      }

      // Serving inside an unregistered `c/app` picks a non-colliding id (`app-3`).
      const srv2 = await startCoopServer({
        project: await openProject(third),
        port: 0,
        env: regEnv,
        now: () => NOW,
        webDistDir: null,
      });
      try {
        const list = JSON.parse((await get(`${srv2.url}/api/v1/projects`)).body) as {
          id: string;
        }[];
        expect(list.map((x) => x.id).sort()).toEqual(['app', 'app-2', 'app-3']);
      } finally {
        await srv2.server.close();
      }
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe('mcp', () => {
  it('coop mcp answers MCP initialize over stdio (DoD)', async () => {
    p = fixture();
    const bin = join(here, 'bin.ts');
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [
        '--conditions=source',
        '--import',
        import.meta.resolve('tsx'),
        bin,
        'mcp',
        '--project',
        p.root,
      ],
      stderr: 'pipe',
    });
    const client = new Client({ name: 'cli-mcp-test', version: '0.0.1' });
    await client.connect(transport);
    try {
      const { tools } = await client.listTools();
      expect(tools.map((t) => t.name)).toContain('coop_hello');
    } finally {
      await client.close();
    }
  });
});
