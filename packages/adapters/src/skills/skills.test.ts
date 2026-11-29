import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it } from 'vitest';
import { NEVER_BREAK } from '@cooperationai/core';
import { createCoopMcpServer } from '@cooperationai/mcp';
import { ADAPTERS, antigravity, claudeCode, codex } from '../adapters.js';
import {
  formatSkillsReport,
  hashSkillDir,
  installOwnSkills,
  lineDiff,
  ownSkillsDir,
  PROJECT_SKILLS,
  readSkillsLock,
  SKILLS_LOCK_FILE,
  skillFormatProblems,
} from './index.js';

const temps: string[] = [];
function temp(): string {
  const dir = mkdtempSync(join(tmpdir(), 'coop-skills-'));
  temps.push(dir);
  return dir;
}
afterEach(() => {
  while (temps.length) rmSync(temps.pop() as string, { recursive: true, force: true });
});

const get = (root: string, rel: string) => readFileSync(join(root, rel), 'utf8');
function put(root: string, rel: string, text: string) {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), text, 'utf8');
}

/** A copy of the real skill sources that a test may change. */
function sources(): string {
  const dir = temp();
  cpSync(ownSkillsDir(), dir, { recursive: true });
  return dir;
}

describe("CooperationAI's own skills", () => {
  it('are the three project skills, each in the Agent Skills format (DoD)', () => {
    const folders = readdirSync(ownSkillsDir()).filter((n) =>
      existsSync(join(ownSkillsDir(), n, 'SKILL.md')),
    );
    for (const name of PROJECT_SKILLS) expect(folders).toContain(name);
    for (const name of folders) expect(skillFormatProblems(join(ownSkillsDir(), name))).toEqual([]);
  });

  it('the format check catches a wrong name, a missing description and missing front matter', () => {
    const dir = temp();
    put(dir, 'my-skill/SKILL.md', '---\nname: My_Skill\n---\nbody\n');
    put(dir, 'other/SKILL.md', '# no front matter\n');
    expect(skillFormatProblems(join(dir, 'my-skill'))).toEqual([
      'my-skill: name "My_Skill" must be 1–64 lowercase letters, digits and hyphens',
      'my-skill: name "My_Skill" must equal the folder name',
      'my-skill: description is missing',
    ]);
    expect(skillFormatProblems(join(dir, 'other'))).toEqual([
      'other: SKILL.md must start with front matter between --- lines',
    ]);
    expect(skillFormatProblems(join(dir, 'none'))).toEqual(['none: no SKILL.md']);
  });

  it('coop-workflow agrees with the rules: every MCP tool it names exists', async () => {
    const text = get(ownSkillsDir(), 'coop-workflow/SKILL.md');
    const named = new Set(text.match(/coop_[a-z_]+/g));
    const server = createCoopMcpServer({ cwd: temp() });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.connect(serverSide);
    const client = new Client({ name: 'test', version: '1.0.0' });
    await client.connect(clientSide);
    const tools = new Set((await client.listTools()).tools.map((t) => t.name));
    await client.close();
    for (const name of named) expect([name, tools.has(name)]).toEqual([name, true]);
    expect(named.size).toBeGreaterThanOrEqual(8);
    expect(NEVER_BREAK.length).toBeGreaterThan(0);
  });

  it('the example plan of coop-plan passes the real coop_plan validation (DoD)', async () => {
    const text = get(ownSkillsDir(), 'coop-plan/SKILL.md');
    const block = /```json coop_plan\n([\s\S]*?)\n```/.exec(text)?.[1];
    expect(block).toBeDefined();
    const plan = JSON.parse(block as string) as { tasks: { estimate: string }[] };

    const root = join(temp(), 'demo');
    put(
      root,
      '.coop/config.json',
      JSON.stringify({ prefix: 'AP', tasksDir: '.coop/tasks', planFile: '.coop/plan.md' }),
    );
    put(root, '.coop/plan.md', '# Plan\n');
    const server = createCoopMcpServer({ cwd: root, now: () => new Date('2026-11-29T12:00:00Z') });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.connect(serverSide);
    const client = new Client({ name: 'test', version: '1.0.0' });
    await client.connect(clientSide);
    const call = async (name: string, args: Record<string, unknown>) =>
      (await client.callTool({ name, arguments: args })) as {
        isError?: boolean;
        content: { text: string }[];
      };
    try {
      expect(
        (await call('coop_hello', { agent: 'claude-code', tool: 'claude-code' })).isError,
      ).not.toBe(true);
      const result = await call('coop_plan', plan as unknown as Record<string, unknown>);
      expect([result.isError === true, result.content[0]?.text]).toEqual([
        false,
        expect.stringMatching(/^Created AP-E\d+, AP-\d+/),
      ]);
      const files = readdirSync(join(root, '.coop/tasks'));
      expect(files).toHaveLength(1 + plan.tasks.length);
      expect(get(root, '.coop/plan.md')).toMatch(/Which columns should the CSV have/);
      // The same plan with a task above 2 days is refused, so the check is real.
      const tooBig = structuredClone(plan);
      (tooBig.tasks[0] as { estimate: string }).estimate = '3d';
      expect((await call('coop_plan', tooBig as unknown as Record<string, unknown>)).isError).toBe(
        true,
      );
    } finally {
      await client.close();
    }
  });
});

describe('installOwnSkills', () => {
  it('copies each skill once per skills folder (shared folders once) and writes the lock', async () => {
    const root = temp();
    const report = await installOwnSkills(root, ADAPTERS);
    // Antigravity and Codex share .agents/skills.
    const folders = ['.claude/skills', '.gemini/skills', '.agents/skills', '.opencode/skills'];
    expect(report.created).toEqual(PROJECT_SKILLS.flatMap((n) => folders.map((f) => `${f}/${n}`)));
    expect(report.excludes).toEqual(report.created.map((p) => `/${p}/`));
    for (const path of report.created)
      expect(get(root, `${path}/SKILL.md`)).toBe(
        get(ownSkillsDir(), `${path.split('/').pop()}/SKILL.md`),
      );
    const lock = readSkillsLock(root);
    expect(Object.keys(lock.skills)).toEqual([...PROJECT_SKILLS]);
    expect(lock.skills['coop-plan']).toEqual({
      source: 'cooperationai',
      hash: hashSkillDir(join(ownSkillsDir(), 'coop-plan')),
      paths: [...folders].sort().map((f) => `${f}/coop-plan`),
    });
  });

  it('a second run changes nothing', async () => {
    const root = temp();
    await installOwnSkills(root, [claudeCode]);
    const lockBefore = get(root, SKILLS_LOCK_FILE);
    const again = await installOwnSkills(root, [claudeCode]);
    expect(again.created).toEqual([]);
    expect(again.changed).toEqual([]);
    expect(again.skipped.map((s) => s.reason)).toEqual(['up to date', 'up to date', 'up to date']);
    expect(get(root, SKILLS_LOCK_FILE)).toBe(lockBefore);
  });

  it('on reconnect updates unchanged copies and shows the diff', async () => {
    const root = temp();
    const src = sources();
    await installOwnSkills(root, [claudeCode, codex], { sourceDir: src });
    const file = join(src, 'coop-plan', 'SKILL.md');
    writeFileSync(
      file,
      readFileSync(file, 'utf8').replace(
        'Prefer several independent',
        'Always prefer several independent',
      ),
    );
    put(src, 'coop-plan/reference/sizes.md', '# Sizes\n');

    const report = await installOwnSkills(root, [claudeCode, codex], { sourceDir: src });
    expect(report.changed.map((c) => c.path)).toEqual([
      '.claude/skills/coop-plan',
      '.agents/skills/coop-plan',
    ]);
    const diff = report.changed[0]?.diff ?? [];
    expect(diff).toContain('reference/sizes.md (new file)');
    expect(diff.some((l) => l.includes('- - **Prefer several independent'))).toBe(true);
    expect(diff.some((l) => l.includes('+ - **Always prefer several independent'))).toBe(true);
    expect(get(root, '.agents/skills/coop-plan/reference/sizes.md')).toBe('# Sizes\n');
    expect(readSkillsLock(root).skills['coop-plan']?.hash).toBe(
      hashSkillDir(join(src, 'coop-plan')),
    );
    expect(formatSkillsReport(report)).toContain('~ .claude/skills/coop-plan');
  });

  it('keeps a copy changed by hand and a foreign folder of the same name', async () => {
    const root = temp();
    const src = sources();
    put(
      root,
      '.agents/skills/coop-workflow/SKILL.md',
      '---\nname: coop-workflow\ndescription: mine\n---\n',
    );
    await installOwnSkills(root, [claudeCode, antigravity], { sourceDir: src });
    const edited = join(root, '.claude/skills/coop-plan/SKILL.md');
    writeFileSync(edited, `${readFileSync(edited, 'utf8')}\nMy own note.\n`);
    const file = join(src, 'coop-plan', 'SKILL.md');
    writeFileSync(file, `${readFileSync(file, 'utf8')}\nNew line.\n`);

    const report = await installOwnSkills(root, [claudeCode, antigravity], { sourceDir: src });
    expect(get(root, '.agents/skills/coop-workflow/SKILL.md')).toContain('description: mine');
    expect(readFileSync(edited, 'utf8')).toContain('My own note.');
    expect(readFileSync(edited, 'utf8')).not.toContain('New line.');
    expect(report.skipped).toEqual(
      expect.arrayContaining([
        {
          path: '.agents/skills/coop-workflow',
          reason: 'a folder of this name that CooperationAI did not install — kept',
        },
        {
          path: '.claude/skills/coop-plan',
          reason: 'changed by hand since it was installed — kept; reinstall by removing the folder',
        },
      ]),
    );
    // The untouched copy in .agents/skills was updated.
    expect(report.changed.map((c) => c.path)).toEqual(['.agents/skills/coop-plan']);
  });
});

describe('lineDiff', () => {
  it('shows removed then added lines with one line of context', () => {
    expect(lineDiff('a\nb\nc\nd\ne\nf', 'a\nb\nC\nd\ne\nf')).toEqual(['  b', '- c', '+ C', '  d']);
    expect(lineDiff('a\nb', 'a\nb')).toEqual([]);
    expect(lineDiff('1\n2\n3\n4\n5\n6\n7', 'x\n2\n3\n4\n5\n6\ny')).toEqual([
      '- 1',
      '+ x',
      '  2',
      '…',
      '  6',
      '- 7',
      '+ y',
    ]);
  });
});
