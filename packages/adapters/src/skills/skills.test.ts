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
import { afterEach, describe, expect, it } from 'vitest';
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

describe('ownSkillsDir (CA-41)', () => {
  it('uses skills/ next to the bundled bin.js, and the repository folder otherwise', () => {
    const pkg = temp();
    put(pkg, 'skills/coop-workflow/SKILL.md', '---\nname: coop-workflow\n---\n');
    expect(ownSkillsDir(pkg)).toBe(join(pkg, 'skills'));
    // Without the bundled folder: four levels up, as from packages/adapters/{src,dist}/skills.
    const deep = join(temp(), 'a', 'b', 'c', 'd');
    mkdirSync(deep, { recursive: true });
    expect(ownSkillsDir(deep)).toBe(join(deep, '..', '..', '..', '..', 'skills'));
    // The repository layout still finds the real skills.
    expect(existsSync(join(ownSkillsDir(), 'coop-workflow', 'SKILL.md'))).toBe(true);
  });
});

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
