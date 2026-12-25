import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { afterEach, describe, expect, it } from 'vitest';
import { isOurRulesCopy, renderRulesCopy } from '@cooperationai/adapters';
import {
  mergeTask,
  openProject,
  parseTaskFile,
  setDefaultWorktreesDir,
  setWorktreesDir,
} from '@cooperationai/core';
import { testProject, type TestProject } from '../test-project.js';

const here = dirname(fileURLToPath(import.meta.url));

let p: TestProject;
afterEach(() => p.remove());

const gitIn = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

describe('coop worktree', () => {
  it('creates the worktree on a new branch, with stubs pointing to the main checkout, and nothing in git status (DoD)', async () => {
    p = testProject();
    p.task('CA-07', { title: 'Progress view' });
    expect((await p.coop('connect')).code).toBe(0);

    const result = await p.coop('worktree', 'CA-07', '--branch', 'feat/progress-view', '--json');
    expect(result.code).toBe(0);
    const report = JSON.parse(result.out) as Record<string, unknown>;
    const path = join(p.root, '..', 'demo-wt', 'CA-07');
    const rules = `${p.root.replaceAll('\\', '/')}/.coop/AGENTS.md`;
    expect(report).toMatchObject({
      taskId: 'CA-07',
      path,
      branch: 'feat/progress-view',
      base: 'main',
      rules,
      stubs: ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md'],
    });

    expect(readFileSync(join(path, 'CLAUDE.md'), 'utf8')).toContain(`@${rules}`);
    expect(readFileSync(join(path, 'GEMINI.md'), 'utf8')).toContain(`@${rules}`);
    expect(readFileSync(join(path, 'AGENTS.md'), 'utf8')).toContain(`read \`${rules}\``);
    const rulesCopy = readFileSync(join(path, '.agents', 'rules', 'coop.md'), 'utf8');
    expect(rulesCopy).toContain('trigger: always_on');
    expect(rulesCopy).toContain(rules);
    expect(existsSync(rules)).toBe(true);
    expect(existsSync(join(path, '.coop'))).toBe(false);
    expect(gitIn(path, 'status', '--porcelain')).toBe('');
    expect(gitIn(path, 'branch', '--show-current').trim()).toBe('feat/progress-view');

    const task = parseTaskFile(
      readFileSync(join(p.root, '.coop', 'tasks', 'CA-07-task.md'), 'utf8'),
    );
    expect(task.ok && [task.task.branch, task.task.worktree]).toEqual(['feat/progress-view', path]);
  });

  it('leaves the project’s versioned CLAUDE.md alone in the worktree', async () => {
    p = testProject();
    p.write('CLAUDE.md', '# Team rules\n');
    p.git('add', 'CLAUDE.md');
    p.git('commit', '-q', '-m', 'rules');
    p.task('CA-07', { title: 'Progress view' });
    await p.coop('connect');
    // The owner commits the managed block (Q4), so worktrees have it too.
    p.git('commit', '-q', '-am', 'coop block');

    const result = await p.coop('worktree', 'CA-07', '--json');
    const report = JSON.parse(result.out) as {
      path: string;
      branch: string;
      stubs: string[];
      skipped: { path: string }[];
    };
    expect(report.branch).toBe('feat/progress-view');
    expect(report.stubs).toEqual(['AGENTS.md', 'GEMINI.md']);
    expect(report.skipped.map((s) => s.path)).toEqual(['CLAUDE.md']);
    // Same content as committed (git may check it out with CRLF where core.autocrlf is on).
    const lf = (text: string) => text.replaceAll('\r\n', '\n');
    expect(lf(readFileSync(join(report.path, 'CLAUDE.md'), 'utf8'))).toBe(
      lf(readFileSync(join(p.root, 'CLAUDE.md'), 'utf8')),
    );
    expect(gitIn(report.path, 'status', '--porcelain')).toBe('');
  });

  it('excludes a stub the main checkout did not need: the owner keeps an unversioned CLAUDE.md', async () => {
    p = testProject();
    p.write('CLAUDE.md', '# My local notes, never committed\n');
    p.task('CA-07', { title: 'Progress view' });
    await p.coop('connect');
    // connect adds the managed block to the owner's file and does not exclude it.
    expect(readFileSync(join(p.root, '.git', 'info', 'exclude'), 'utf8')).not.toContain(
      '/CLAUDE.md',
    );

    const { out } = await p.coop('worktree', 'CA-07', '--json');
    const report = JSON.parse(out) as { path: string; stubs: string[] };
    expect(report.stubs).toContain('CLAUDE.md');
    expect(gitIn(report.path, 'status', '--porcelain')).toBe('');
  });

  it('refuses a branch with the task id, a bad name, an existing branch, a second worktree, an unknown task', async () => {
    p = testProject();
    p.task('CA-07', { title: 'Progress view' });
    p.task('CA-08', { title: 'Graph view' });
    await p.coop('connect');
    expect((await p.coop('worktree', 'CA-07', '--branch', 'feat/ca-07-view')).code).toBe(2);
    expect((await p.coop('worktree', 'CA-07', '--branch', 'Progress View')).code).toBe(2);
    p.git('branch', 'feat/taken');
    expect((await p.coop('worktree', 'CA-07', '--branch', 'feat/taken')).err).toContain(
      'already exists',
    );
    expect((await p.coop('worktree', 'CA-07', '--branch', 'feat/one')).code).toBe(0);
    expect((await p.coop('worktree', 'CA-07', '--branch', 'feat/two')).err).toContain(
      'the task has a worktree',
    );
    expect((await p.coop('worktree', 'CA-99')).code).toBe(3);
    expect((await p.coop('worktree')).code).toBe(2);
  });

  it('refuses cleanly on a detached HEAD without --base', async () => {
    p = testProject();
    p.task('CA-07', { title: 'Progress view' });
    await p.coop('connect');
    p.git('checkout', '--detach', '--quiet', 'HEAD');
    const refused = await p.coop('worktree', 'CA-07');
    expect(refused.code).toBe(1);
    expect(refused.err).toContain('detached');
  });

  it('agents in the worktree reach the board of the main checkout', async () => {
    p = testProject();
    p.task('CA-07', { title: 'Progress view' });
    await p.coop('connect');
    const { out } = await p.coop('worktree', 'CA-07', '--json');
    const path = (JSON.parse(out) as { path: string }).path;
    const board = await p.coopIn(path, 'board', '--json');
    expect(board.code).toBe(0);
    expect((JSON.parse(board.out) as { tasks: { id: string }[] }).tasks.map((t) => t.id)).toEqual([
      'CA-07',
    ]);
  });

  it('installs own skills for detected tools, excludes them cleanly, and keeps .coop out of the worktree (CA-28 DoD)', async () => {
    const fakeBin = mkdtempSync(join(tmpdir(), 'coop-wt-bin-'));
    try {
      mkdirSync(fakeBin, { recursive: true });
      writeFileSync(join(fakeBin, process.platform === 'win32' ? 'claude.cmd' : 'claude'), '');
      p = testProject({}, 'demo', { PATH: fakeBin, PATHEXT: '.EXE;.CMD' });
      p.task('CA-07', { title: 'Progress view' });
      expect((await p.coop('connect')).code).toBe(0);

      const res = await p.coop('worktree', 'CA-07', '--branch', 'feat/progress-view');
      expect(res.code).toBe(0);
      expect(res.out).toContain('Skills:');
      expect(res.out).toContain('+ .claude/skills/coop-workflow');

      const wtPath = join(p.root, '..', 'demo-wt', 'CA-07');
      expect(existsSync(join(wtPath, '.claude', 'skills', 'coop-workflow', 'SKILL.md'))).toBe(true);
      expect(existsSync(join(wtPath, '.claude', 'skills', 'coop-plan', 'SKILL.md'))).toBe(true);
      expect(existsSync(join(wtPath, '.claude', 'skills', 'coop-skill-scout', 'SKILL.md'))).toBe(
        true,
      );
      expect(existsSync(join(wtPath, '.coop'))).toBe(false);
      expect(gitIn(wtPath, 'status', '--short').trim()).toBe('');

      // Agents inside the worktree still reach the main checkout board.
      const board = await p.coopIn(wtPath, 'board', '--json');
      expect(board.code).toBe(0);
      expect((JSON.parse(board.out) as { tasks: { id: string }[] }).tasks.map((t) => t.id)).toEqual(
        ['CA-07'],
      );
    } finally {
      rmSync(fakeBin, { recursive: true, force: true });
    }
  });

  it('installs no skills and says so when no agent tool is detected', async () => {
    p = testProject();
    p.task('CA-07', { title: 'Progress view' });
    expect((await p.coop('connect')).code).toBe(0);

    const res = await p.coop('worktree', 'CA-07', '--branch', 'feat/progress-view');
    expect(res.code).toBe(0);
    expect(res.out).toContain('Agent configs: none written (no agent tools detected)');
    expect(res.out).toContain('Skills: none installed (no agent tools detected)');
  });

  it('writes MCP configs in the worktree, excludes them cleanly, and coop mcp answers coop_board from the worktree (CA-29 DoD)', async () => {
    const fakeBin = mkdtempSync(join(tmpdir(), 'coop-wt-mcp-bin-'));
    let client: Client | null = null;
    try {
      mkdirSync(fakeBin, { recursive: true });
      writeFileSync(join(fakeBin, process.platform === 'win32' ? 'claude.cmd' : 'claude'), '');
      p = testProject({}, 'demo', { PATH: fakeBin, PATHEXT: '.EXE;.CMD' });
      p.task('CA-07', { title: 'Progress view' });
      expect((await p.coop('connect')).code).toBe(0);

      const res = await p.coop('worktree', 'CA-07', '--branch', 'feat/progress-view');
      expect(res.code).toBe(0);
      expect(res.out).toContain('Agent configs:');
      expect(res.out).toContain('+ .mcp.json');

      const wtPath = join(p.root, '..', 'demo-wt', 'CA-07');
      const mcpJson = JSON.parse(readFileSync(join(wtPath, '.mcp.json'), 'utf8')) as {
        mcpServers: Record<string, unknown>;
      };
      expect(mcpJson.mcpServers['cooperationai']).toEqual({ command: 'coop', args: ['mcp'] });
      expect(gitIn(wtPath, 'status', '--short').trim()).toBe('');

      // Start real `coop mcp` with cwd = worktree and call `coop_board`.
      const bin = join(here, '..', 'bin.ts');
      const transport = new StdioClientTransport({
        command: process.execPath,
        args: ['--conditions=source', '--import', import.meta.resolve('tsx'), bin, 'mcp'],
        cwd: wtPath,
      });
      client = new Client({ name: 'wt-test', version: '1.0.0' });
      await client.connect(transport);
      await client.callTool({ name: 'coop_hello', arguments: { tool: 'claude-code' } });
      const boardRes = (await client.callTool({ name: 'coop_board', arguments: {} })) as {
        isError?: boolean;
        content: { text: string }[];
      };
      expect(boardRes.isError, boardRes.content[0]?.text).not.toBe(true);
      expect(boardRes.content[0]?.text).toContain('CA-07');
    } finally {
      if (client) await client.close();
      rmSync(fakeBin, { recursive: true, force: true });
    }
  });

  it('leaves a versioned .mcp.json clean across connect, worktree, and merge (CA-34 DoD)', async () => {
    const fakeBin = mkdtempSync(join(tmpdir(), 'coop-wt-tracked-mcp-bin-'));
    try {
      mkdirSync(fakeBin, { recursive: true });
      writeFileSync(join(fakeBin, process.platform === 'win32' ? 'claude.cmd' : 'claude'), '');
      p = testProject({}, 'demo', { PATH: fakeBin, PATHEXT: '.EXE;.CMD' });
      const ownerMcp =
        JSON.stringify({ mcpServers: { mine: { command: 'my-mcp', args: [] } } }, null, 2) + '\n';
      p.write('.mcp.json', ownerMcp);
      p.git('add', '.mcp.json');
      p.git('commit', '-q', '-m', 'track .mcp.json');

      // 1. coop connect leaves the tracked .mcp.json untouched and reports what to do.
      const connected = await p.coop('connect');
      expect(connected.code).toBe(0);
      expect(connected.out).toContain('.mcp.json');
      expect(connected.out).toContain('tracked by git');
      expect(connected.out).toContain('coop setup --mcp');
      expect(gitIn(p.root, 'status', '--short').trim()).toBe('');
      expect(readFileSync(join(p.root, '.mcp.json'), 'utf8').replaceAll('\r\n', '\n')).toBe(
        ownerMcp,
      );

      // 2. coop worktree leaves the tracked .mcp.json untouched in the worktree too.
      p.task('CA-07', { title: 'Progress view', status: 'done' });
      const res = await p.coop('worktree', 'CA-07', '--branch', 'feat/progress-view');
      expect(res.code).toBe(0);
      expect(res.out).toContain('= .mcp.json (tracked by git');
      expect(res.out).toContain('coop setup --mcp');

      const wtPath = join(p.root, '..', 'demo-wt', 'CA-07');
      expect(gitIn(p.root, 'status', '--short').trim()).toBe('');
      expect(gitIn(wtPath, 'status', '--short').trim()).toBe('');
      expect(readFileSync(join(wtPath, '.mcp.json'), 'utf8').replaceAll('\r\n', '\n')).toBe(
        ownerMcp,
      );

      // 3. Commit work in the worktree and merge from the page (CA-20): not blocked by .mcp.json.
      writeFileSync(join(wtPath, 'feature.txt'), 'done\n', 'utf8');
      gitIn(wtPath, 'add', 'feature.txt');
      gitIn(wtPath, 'commit', '-q', '-m', 'feat: add feature');
      const project = await openProject(p.root);
      const merged = await mergeTask(project, 'CA-07', { checks: [] });
      expect(merged.ok).toBe(true);
      expect(existsSync(join(p.root, 'feature.txt'))).toBe(true);
      expect(readFileSync(join(p.root, '.mcp.json'), 'utf8').replaceAll('\r\n', '\n')).toBe(
        ownerMcp,
      );
    } finally {
      rmSync(fakeBin, { recursive: true, force: true });
    }
  });

  it('leaves a git-tracked Antigravity rules copy untouched and reports it (CA-34)', async () => {
    p = testProject({}, 'demo', { PATH: '' });
    const trackedCopy = renderRulesCopy('.coop/AGENTS.md');
    expect(isOurRulesCopy(trackedCopy)).toBe(true);
    p.write('.agents/rules/coop.md', trackedCopy);
    p.git('add', '.agents/rules/coop.md');
    p.git('commit', '-q', '-m', 'track .agents/rules/coop.md');

    expect((await p.coop('connect')).code).toBe(0);
    p.task('CA-07', { title: 'Progress view' });
    const res = await p.coop('worktree', 'CA-07', '--branch', 'feat/progress-view');
    expect(res.code).toBe(0);
    expect(res.out).toContain('= .agents/rules/coop.md (tracked by git');

    const wtPath = join(p.root, '..', 'demo-wt', 'CA-07');
    expect(gitIn(wtPath, 'status', '--short').trim()).toBe('');
    expect(
      readFileSync(join(wtPath, '.agents', 'rules', 'coop.md'), 'utf8').replaceAll('\r\n', '\n'),
    ).toBe(trackedCopy);
  });

  it('excludes newly created MCP configs when the tool was installed after coop connect', async () => {
    const fakeBin = mkdtempSync(join(tmpdir(), 'coop-wt-late-tool-'));
    try {
      // Connect while NO agent tool is installed (so /.mcp.json is not excluded yet).
      const dynamicEnv: NodeJS.ProcessEnv = { PATH: '' };
      p = testProject({}, 'demo', dynamicEnv);
      p.task('CA-07', { title: 'Progress view' });
      expect((await p.coop('connect')).code).toBe(0);
      expect(readFileSync(join(p.root, '.git', 'info', 'exclude'), 'utf8')).not.toContain(
        '/.mcp.json',
      );

      // Install fake claude after connect, then create the task worktree.
      mkdirSync(fakeBin, { recursive: true });
      writeFileSync(join(fakeBin, process.platform === 'win32' ? 'claude.cmd' : 'claude'), '');
      dynamicEnv['PATH'] = fakeBin;
      dynamicEnv['PATHEXT'] = '.EXE;.CMD';

      const res = await p.coop('worktree', 'CA-07', '--branch', 'feat/progress-view');
      expect(res.code).toBe(0);
      const wtPath = join(p.root, '..', 'demo-wt', 'CA-07');
      expect(existsSync(join(wtPath, '.mcp.json'))).toBe(true);
      expect(readFileSync(join(p.root, '.git', 'info', 'exclude'), 'utf8')).toContain('/.mcp.json');
      expect(gitIn(wtPath, 'status', '--short').trim()).toBe('');
    } finally {
      rmSync(fakeBin, { recursive: true, force: true });
    }
  });
});

describe('connect keeps the rules current', () => {
  it('rewrites a rules file from an older version, keeps one that is not ours', async () => {
    p = testProject();
    await p.coop('connect');
    const rules = join(p.root, '.coop', 'AGENTS.md');
    writeFileSync(
      rules,
      readFileSync(rules, 'utf8').replace(/rules version \d+\./, 'rules version 1.'),
    );
    expect(JSON.parse((await p.coop('connect', '--json')).out)).toMatchObject({
      changed: [expect.stringMatching(/^\.coop\/AGENTS\.md \(rules version \d+\)$/)],
    });
    writeFileSync(rules, '# My own\n');
    const kept = JSON.parse((await p.coop('connect', '--json')).out) as { changed: string[] };
    expect(kept.changed).toEqual([]);
    expect(readFileSync(rules, 'utf8')).toBe('# My own\n');
  });
});

describe('coop worktree in a chosen folder (CA-45)', () => {
  it('uses the default of the computer when the project has no folder of its own (CA-47)', async () => {
    p = testProject();
    p.task('CA-07', { title: 'Progress view' });
    expect((await p.coop('connect')).code).toBe(0);
    const disk = join(p.root, '..', 'default-disk');
    await setDefaultWorktreesDir(disk, {
      env: { COOP_CONFIG_DIR: join(p.root, '..', 'fake-config') },
    });
    const res = await p.coop('worktree', 'CA-07', '--branch', 'feat/progress-view', '--json');
    expect(res.code).toBe(0);
    expect((JSON.parse(res.out) as { path: string }).path).toBe(join(disk, 'demo-wt', 'CA-07'));
  });

  it('creates it there, records the path, and merging removes the whole folder (DoD)', async () => {
    p = testProject();
    p.task('CA-07', { title: 'Progress view', status: 'done' });
    expect((await p.coop('connect')).code).toBe(0);
    const disk = join(p.root, '..', 'other-disk');
    await setWorktreesDir(p.root, disk, {
      env: { COOP_CONFIG_DIR: join(p.root, '..', 'fake-config') },
    });

    const res = await p.coop('worktree', 'CA-07', '--branch', 'feat/progress-view', '--json');
    expect(res.code).toBe(0);
    const path = join(disk, 'demo-wt', 'CA-07');
    expect((JSON.parse(res.out) as { path: string }).path).toBe(path);
    expect(existsSync(join(p.root, '..', 'demo-wt'))).toBe(false);
    const file = join(p.root, '.coop', 'tasks', 'CA-07-task.md');
    expect(readFileSync(file, 'utf8')).toContain(`worktree: ${path}`);

    writeFileSync(join(path, 'feature.txt'), 'done\n', 'utf8');
    gitIn(path, 'add', 'feature.txt');
    gitIn(path, 'commit', '-q', '-m', 'feat: add feature');
    // A dependency folder with a junction, as pnpm makes it: git leaves it behind on Windows.
    writeFileSync(join(p.root, '.git', 'info', 'exclude'), 'node_modules\n', { flag: 'a' });
    const store = join(p.root, '..', 'store');
    mkdirSync(store);
    writeFileSync(join(store, 'index.js'), 'shared\n');
    mkdirSync(join(path, 'node_modules'));
    symlinkSync(store, join(path, 'node_modules', 'dep'), 'junction');

    const merged = await mergeTask(await openProject(p.root), 'CA-07', { checks: [] });
    expect(merged).toMatchObject({ ok: true, worktreeRemoved: true });
    expect(existsSync(path)).toBe(false);
    expect(readFileSync(join(store, 'index.js'), 'utf8')).toBe('shared\n');
  });
});
