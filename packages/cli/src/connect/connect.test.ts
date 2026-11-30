import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ownSkillsDir, PROJECT_SKILLS } from '@cooperationai/adapters';
import { detectAgentTools, detectStack, getConfigDir, readRegistry } from '@cooperationai/core';
import type { Io } from '../io.js';
import { run } from '../run.js';
import { connectProject, formatReport, prefixFor, readmeDescription } from './connect.js';

let base: string;
let env: NodeJS.ProcessEnv;

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'coop-connect-'));
  const fakeHome = join(base, 'fake-home');
  env = {
    COOP_CONFIG_DIR: join(base, 'machine-config'),
    PATH: '',
    HOME: fakeHome,
    USERPROFILE: fakeHome,
  };
});
afterEach(() => rmSync(base, { recursive: true, force: true }));

const write = (path: string, text: string) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text, 'utf8');
};
const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const repo = (name: string) => {
  const dir = join(base, name);
  mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-q', '-b', 'main');
  return dir;
};
const commitAll = (dir: string) => {
  git(dir, 'add', '-A');
  git(
    dir,
    '-c',
    'user.email=t@e.st',
    '-c',
    'user.name=T',
    'commit',
    '-q',
    '--allow-empty',
    '-m',
    'init',
  );
};

async function coop(cwd: string, ...args: string[]) {
  let out = '';
  let err = '';
  const io: Io = {
    cwd,
    env,
    stdout: (t) => (out += t),
    stderr: (t) => (err += t),
    now: () => new Date('2026-11-29T12:00:00Z'),
  };
  const code = await run(args, io);
  return { code, out, err, json: () => JSON.parse(out) as Record<string, unknown> };
}

/** Every file under a folder with its bytes (git's object store is left out, its exclude kept). */
function tree(dir: string): Record<string, string> {
  const files: Record<string, string> = {};
  const walk = (d: string) => {
    for (const name of readdirSync(d)) {
      const path = join(d, name);
      const rel = relative(dir, path).replaceAll('\\', '/');
      if (statSync(path).isDirectory()) {
        if (rel === '.git') {
          files['.git/info/exclude'] = readFileSync(join(path, 'info', 'exclude'), 'utf8');
          continue;
        }
        walk(path);
      } else files[rel] = readFileSync(path, 'utf8');
    }
  };
  walk(dir);
  return files;
}

describe('an existing repository with its own CLAUDE.md', () => {
  it('creates the .coop scaffold, excludes it locally, registers the project, and leaves the owner files alone', async () => {
    const dir = repo('shop-app');
    write(join(dir, 'CLAUDE.md'), '# My own rules\n\nKeep this.\n');
    write(join(dir, '.gitignore'), 'node_modules/\n');
    write(
      join(dir, 'README.md'),
      '# Shop app\n\n![badge](x.svg)\n\nA small shop for local makers.\nIt sells things.\n\n## Install\n',
    );
    write(
      join(dir, 'package.json'),
      JSON.stringify({
        dependencies: { react: '1' },
        devDependencies: { vite: '1', typescript: '1' },
      }),
    );
    write(join(dir, 'pnpm-lock.yaml'), '');
    write(join(dir, 'Dockerfile'), 'FROM node\n');
    write(join(dir, '.github', 'workflows', 'ci.yml'), 'on: push\n');
    commitAll(dir);

    const result = await coop(dir, 'connect', '--json');
    expect(result.code).toBe(0);
    const report = result.json();
    expect(report).toMatchObject({
      root: dir,
      name: 'shop-app',
      created: [
        '.coop/',
        '.coop/config.json',
        '.coop/plan.md',
        '.coop/tasks/',
        '.coop/tasks/_template.md',
        '.coop/AGENTS.md',
        'AGENTS.md (points to the rules)',
        'GEMINI.md (points to the rules)',
      ],
      changed: [
        '.git/info/exclude (.coop/)',
        'CLAUDE.md (managed block — your text is unchanged)',
        '.git/info/exclude (/AGENTS.md, /GEMINI.md)',
      ],
      stack: ['Docker', 'GitHub Actions', 'Node.js', 'pnpm', 'React', 'TypeScript', 'Vite'],
      registry: { id: 'shop-app', added: true },
    });

    // The owner's CLAUDE.md: their text byte for byte, then only the managed block (§9.3).
    expect(readFileSync(join(dir, 'CLAUDE.md'), 'utf8')).toBe(
      '# My own rules\n\nKeep this.\n\n<!-- coop:start -->\nCooperationAI — how agents work together on this project (tasks, reviews, rules):\n@.coop/AGENTS.md\n<!-- coop:end -->\n',
    );
    expect(readFileSync(join(dir, '.gitignore'), 'utf8')).toBe('node_modules/\n');
    expect(JSON.parse(readFileSync(join(dir, '.coop', 'config.json'), 'utf8'))).toEqual({
      prefix: 'SA',
      tasksDir: '.coop/tasks',
      planFile: '.coop/plan.md',
      stack: ['Docker', 'GitHub Actions', 'Node.js', 'pnpm', 'React', 'TypeScript', 'Vite'],
    });
    expect(readFileSync(join(dir, '.coop', 'plan.md'), 'utf8')).toContain(
      '# shop-app\n\nA small shop for local makers. It sells things.\n',
    );
    expect(readFileSync(join(dir, '.git', 'info', 'exclude'), 'utf8')).toMatch(
      /\n\.coop\/\n[\s\S]*\n\/AGENTS\.md\n\/GEMINI\.md\n$/,
    );
    // git sees only the managed block in the owner's versioned CLAUDE.md (theirs to commit or
    // revert, Q4); .coop/ and the new stubs are excluded locally.
    expect(git(dir, 'status', '--porcelain')).toBe(' M CLAUDE.md\n');
    // The board works right away.
    expect((await coop(dir, 'board')).code).toBe(0);
    expect((await readRegistry({ env })).projects.map((p) => p.path)).toEqual([dir]);
  });

  it('a second run changes nothing (identical tree) and says it is already there', async () => {
    const dir = repo('app');
    write(join(dir, 'package.json'), '{}');
    commitAll(dir);
    expect((await coop(dir, 'connect')).code).toBe(0);
    const before = tree(dir);
    const second = await coop(dir, 'connect', '--json');
    expect(second.json()).toMatchObject({ created: [], changed: [], registry: { added: false } });
    expect(tree(dir)).toEqual(before);
    expect((await readRegistry({ env })).projects).toHaveLength(1);
  });

  it('a run after the stack changed updates only the stack; the prefix and the plan stay', async () => {
    const dir = repo('app');
    commitAll(dir);
    await coop(dir, 'connect', '--prefix', 'XY');
    write(join(dir, '.coop', 'plan.md'), '# my own plan\n');
    write(join(dir, 'go.mod'), 'module x\n');
    const result = await coop(dir, 'connect', '--prefix', 'ZZ', '--json');
    expect(result.json()).toMatchObject({ created: [], changed: ['.coop/config.json (stack)'] });
    expect(JSON.parse(readFileSync(join(dir, '.coop', 'config.json'), 'utf8'))).toMatchObject({
      prefix: 'XY',
      stack: ['Go'],
    });
    expect(readFileSync(join(dir, '.coop', 'plan.md'), 'utf8')).toBe('# my own plan\n');
  });

  it('connects the repository root when run in a sub-folder', async () => {
    const dir = repo('app');
    mkdirSync(join(dir, 'src', 'deep'), { recursive: true });
    commitAll(dir);
    expect((await coop(join(dir, 'src', 'deep'), 'connect', '--json')).json()).toMatchObject({
      root: dir,
    });
  });

  it('refuses a task worktree and names the main checkout', async () => {
    const dir = repo('app');
    write(join(dir, 'a.txt'), 'a');
    commitAll(dir);
    git(dir, 'worktree', 'add', '-q', join(base, 'wt'), '-b', 'feat/x');
    const result = await coop(join(base, 'wt'), 'connect');
    expect(result.code).toBe(1);
    expect(result.err).toContain('connect the main checkout instead');
  });
});

describe('a folder without git', () => {
  it('is refused without --init-git and changes nothing', async () => {
    const dir = join(base, 'empty');
    mkdirSync(dir);
    const result = await coop(dir, 'connect');
    expect(result.code).toBe(1);
    expect(result.err).toContain('is not a git repository');
    expect(readdirSync(dir)).toEqual([]);
  });

  it('an empty folder with --init-git gets git and the scaffold', async () => {
    const dir = join(base, 'empty');
    mkdirSync(dir);
    const result = await coop(dir, 'connect', '--init-git', '--json');
    expect(result.code).toBe(0);
    expect(result.json()['created']).toEqual([
      `${join(dir, '.git')} (git init)`,
      '.coop/',
      '.coop/config.json',
      '.coop/plan.md',
      '.coop/tasks/',
      '.coop/tasks/_template.md',
      '.coop/AGENTS.md',
      'AGENTS.md (points to the rules)',
      'CLAUDE.md (points to the rules)',
      'GEMINI.md (points to the rules)',
    ]);
    expect(existsSync(join(dir, '.git'))).toBe(true);
    expect(JSON.parse(readFileSync(join(dir, '.coop', 'config.json'), 'utf8'))).toMatchObject({
      prefix: 'EM',
      stack: [],
    });
  });

  it('a path that is not a folder', async () => {
    expect((await coop(base, 'connect', 'nope')).code).toBe(3);
  });
});

describe('a git URL', () => {
  let url: string;
  beforeEach(() => {
    const source = repo('source');
    write(join(source, 'README.md'), '# Remote\n\nCloned from a URL.\n');
    commitAll(source);
    const bare = join(base, 'remote.git');
    git(base, 'clone', '-q', '--bare', source, bare);
    url = pathToFileURL(bare).href;
  });

  it('asks where to clone it', async () => {
    const result = await coop(base, 'connect', url);
    expect(result.code).toBe(2);
    expect(result.err).toContain(`coop connect ${url} --into ${join(base, 'remote')}`);
  });

  it('clones into the confirmed folder and connects it', async () => {
    const into = join(base, 'work', 'remote');
    const result = await coop(base, 'connect', url, '--into', into, '--json');
    expect(result.code).toBe(0);
    expect(result.json()).toMatchObject({
      root: into,
      created: [
        `${into} (clone of ${url})`,
        '.coop/',
        '.coop/config.json',
        '.coop/plan.md',
        '.coop/tasks/',
        '.coop/tasks/_template.md',
        '.coop/AGENTS.md',
        'AGENTS.md (points to the rules)',
        'CLAUDE.md (points to the rules)',
        'GEMINI.md (points to the rules)',
      ],
    });
    expect(readFileSync(join(into, 'README.md'), 'utf8')).toContain('Cloned from a URL.');
    expect(readFileSync(join(into, '.coop', 'plan.md'), 'utf8')).toContain('Cloned from a URL.');
  });

  it('never clones into a folder that has files', async () => {
    const into = join(base, 'busy');
    write(join(into, 'keep.txt'), 'x');
    const result = await coop(base, 'connect', url, '--into', into);
    expect(result.code).toBe(1);
    expect(readdirSync(into)).toEqual(['keep.txt']);
  });

  it('refuses --into when it points to an existing file (not ENOTDIR)', async () => {
    const file = join(base, 'existing.txt');
    write(file, 'keep me');
    const result = await coop(base, 'connect', url, '--into', file);
    expect(result.code).toBe(1);
    expect(result.err).toContain('is a file');
    expect(readFileSync(file, 'utf8')).toBe('keep me');
  });
});

describe('helpers', () => {
  it('derives a task prefix from the name', () => {
    expect(
      ['CooperationAI', 'demo-shop', 'api', 'my_cool_app', '2fast', 'JustMakeAwsomeCv'].map(
        prefixFor,
      ),
    ).toEqual(['CA', 'DS', 'AP', 'MCA', 'T2F', 'JMA']);
  });

  it('reads the first prose paragraph of the README', () => {
    const dir = join(base, 'r');
    write(
      join(dir, 'readme.md'),
      '<p align="center">logo</p>\n\n# Title\n\n- list\n\nThe real   text.\n',
    );
    expect(readmeDescription(dir)).toBe('The real text.');
    expect(readmeDescription(base)).toBeNull();
  });

  it('detects .NET, Python and compose files, and skips node_modules', () => {
    const dir = join(base, 's');
    write(join(dir, 'src', 'Api', 'Api.csproj'), '<Project/>');
    write(join(dir, 'pyproject.toml'), '');
    write(join(dir, 'compose.yaml'), '');
    write(join(dir, 'node_modules', 'x', 'Cargo.toml'), '');
    expect(detectStack(dir)).toEqual(['.NET', 'Docker Compose', 'Python']);
  });

  it('finds agent tools on PATH, with the Windows extensions', () => {
    const bin = join(base, 'bin');
    write(join(bin, process.platform === 'win32' ? 'claude.cmd' : 'claude'), '');
    write(join(bin, process.platform === 'win32' ? 'codex.exe' : 'codex'), '');
    expect(detectAgentTools({ PATH: bin, PATHEXT: '.EXE;.CMD' })).toEqual(['claude-code', 'codex']);
    expect(detectAgentTools({ PATH: '' })).toEqual([]);
  });
});

describe('monorepos', () => {
  it('reads the dependencies of every workspace package.json', () => {
    const dir = join(base, 'mono');
    write(
      join(dir, 'package.json'),
      JSON.stringify({ packageManager: 'pnpm@12.0.0', devDependencies: { typescript: '1' } }),
    );
    write(
      join(dir, 'packages', 'web', 'package.json'),
      JSON.stringify({ dependencies: { react: '1' }, devDependencies: { vite: '1' } }),
    );
    write(
      join(dir, 'apps', 'api', 'package.json'),
      JSON.stringify({ dependencies: { fastify: '1' } }),
    );
    expect(detectStack(dir)).toEqual(['Fastify', 'Node.js', 'pnpm', 'React', 'TypeScript', 'Vite']);
  });
});

describe('test isolation (AGENTS.md rule 5)', () => {
  it('the machine config folder resolves to a temporary folder in every test, also without options', () => {
    expect(getConfigDir().startsWith(tmpdir())).toBe(true);
    expect(
      getConfigDir({
        env: { APPDATA: process.env['APPDATA'] ?? '' },
        platform: 'win32',
      }).startsWith(tmpdir()),
    ).toBe(true);
  });
});

describe('agent configs, --hook, and coop doctor', () => {
  it('merges into an untracked owner .mcp.json and skips a commented opencode.jsonc byte for byte (DoD)', async () => {
    const dir = repo('with-configs');
    const fakeHome = env['HOME'] as string;
    mkdirSync(join(fakeHome, '.claude'), { recursive: true });
    mkdirSync(join(fakeHome, '.config', 'opencode'), { recursive: true });

    const ownerMcp = '{\n  "mcpServers": {\n    "mine": { "command": "my-mcp" }\n  }\n}\n';
    const ownerOpencode = '{\n  // owner comment\n  "theme": "dark"\n}\n';
    write(join(dir, 'opencode.jsonc'), ownerOpencode);
    commitAll(dir);
    // Untracked local .mcp.json: CooperationAI merges its entry without touching the owner's server.
    write(join(dir, '.mcp.json'), ownerMcp);

    const res = await coop(dir, 'connect', '--json');
    expect(res.code).toBe(0);
    const report = res.json() as {
      changed: string[];
      skipped: { path: string; reason: string }[];
    };

    const mergedMcp = JSON.parse(readFileSync(join(dir, '.mcp.json'), 'utf8')) as {
      mcpServers: Record<string, unknown>;
    };
    expect(mergedMcp.mcpServers['mine']).toEqual({ command: 'my-mcp' });
    expect(mergedMcp.mcpServers['cooperationai']).toEqual({ command: 'coop', args: ['mcp'] });
    expect(report.changed).toContain('.mcp.json (MCP entry added)');
    expect(readFileSync(join(dir, '.git', 'info', 'exclude'), 'utf8')).not.toContain('.mcp.json');

    expect(readFileSync(join(dir, 'opencode.jsonc'), 'utf8')).toBe(ownerOpencode);
    expect(report.skipped.some((s) => s.path === 'opencode.jsonc')).toBe(true);
    // Without --hook, Claude Code's session hook is not written.
    expect(existsSync(join(dir, '.claude', 'settings.local.json'))).toBe(false);
  });

  it('adds Claude Code SessionStart hook with --brief only when --hook is passed', async () => {
    const dir = repo('with-hook');
    const fakeHome = env['HOME'] as string;
    mkdirSync(join(fakeHome, '.claude'), { recursive: true });
    commitAll(dir);

    const res = await coop(dir, 'connect', '--hook', '--json');
    expect(res.code).toBe(0);
    const settings = readFileSync(join(dir, '.claude', 'settings.local.json'), 'utf8');
    expect(settings).toContain('coop board --mine claude-code --brief');
    expect(readFileSync(join(dir, '.git', 'info', 'exclude'), 'utf8')).toContain(
      '/.claude/settings.local.json',
    );
  });

  it('coop doctor reports every instruction file and MCP entry ok after connect (DoD)', async () => {
    const dir = repo('doctor-ok');
    const fakeHome = env['HOME'] as string;
    const bin = join(base, 'fake-bin');
    mkdirSync(join(fakeHome, '.claude'), { recursive: true });
    mkdirSync(join(fakeHome, '.gemini', 'config'), { recursive: true });
    mkdirSync(join(fakeHome, '.codex'), { recursive: true });
    mkdirSync(join(fakeHome, '.config', 'opencode'), { recursive: true });
    write(join(bin, process.platform === 'win32' ? 'gemini.cmd' : 'gemini'), '');
    env['PATH'] = bin;
    commitAll(dir);

    expect((await coop(dir, 'connect')).code).toBe(0);

    const docJson = await coop(dir, 'doctor', '--json');
    expect(docJson.code).toBe(0);
    const report = docJson.json() as {
      rules: { status: string };
      adapters: { id: string; checks: { what: string; status: string }[] }[];
    };
    expect(report.rules.status).toBe('ok');
    for (const adapter of report.adapters) {
      const instr = adapter.checks.find((c) => c.what === 'instruction file');
      const mcp = adapter.checks.find((c) => c.what === 'MCP server');
      expect(instr?.status).toBe('ok');
      expect(mcp?.status).toBe('ok');
    }

    const docText = await coop(dir, 'doctor');
    expect(docText.code).toBe(0);
    expect(docText.out).toContain('✔ rules file');
    expect(docText.out).toContain('✔ MCP server');
  });
});

describe('own skills installation in coop connect (CA-27)', () => {
  it('installs skills for detected tools, excludes them locally, and reports up to date on a second run (DoD)', async () => {
    const dir = repo('with-skills');
    const fakeHome = env['HOME'] as string;
    mkdirSync(join(fakeHome, '.claude'), { recursive: true });
    mkdirSync(join(fakeHome, '.codex'), { recursive: true });
    commitAll(dir);

    const first = await coop(dir, 'connect', '--json');
    expect(first.code).toBe(0);
    const firstJson = first.json() as {
      skills: {
        created: string[];
        changed: { path: string; diff: string[] }[];
        skipped: { path: string; reason: string }[];
      };
    };
    const expectedPaths = PROJECT_SKILLS.flatMap((n) => [
      `.claude/skills/${n}`,
      `.agents/skills/${n}`,
    ]);
    expect(firstJson.skills.created).toEqual(expectedPaths);
    expect(firstJson.skills.changed).toEqual([]);
    expect(existsSync(join(dir, '.coop', 'skills.lock.json'))).toBe(true);

    const exclude = readFileSync(join(dir, '.git', 'info', 'exclude'), 'utf8');
    for (const p of expectedPaths) {
      expect(exclude).toContain(`/${p}/`);
      expect(existsSync(join(dir, p, 'SKILL.md'))).toBe(true);
    }

    const beforeSecond = tree(dir);
    const second = await coop(dir, 'connect', '--json');
    expect(second.code).toBe(0);
    const secondJson = second.json() as {
      skills: {
        created: string[];
        changed: { path: string; diff: string[] }[];
        skipped: { path: string; reason: string }[];
      };
    };
    expect(secondJson.skills.created).toEqual([]);
    expect(secondJson.skills.changed).toEqual([]);
    expect(secondJson.skills.skipped).toEqual(
      expectedPaths.map((p) => ({ path: p, reason: 'up to date' })),
    );
    expect(tree(dir)).toEqual(beforeSecond);
  });

  it('keeps a hand-edited .claude/skills/coop-plan/SKILL.md byte for byte and reports it as kept (DoD)', async () => {
    const dir = repo('hand-edited-skill');
    const fakeHome = env['HOME'] as string;
    mkdirSync(join(fakeHome, '.claude'), { recursive: true });
    commitAll(dir);

    expect((await coop(dir, 'connect')).code).toBe(0);
    const skillPath = join(dir, '.claude', 'skills', 'coop-plan', 'SKILL.md');
    const edited = `${readFileSync(skillPath, 'utf8')}\n<!-- owner custom note -->\n`;
    writeFileSync(skillPath, edited, 'utf8');

    const againJson = await coop(dir, 'connect', '--json');
    expect(againJson.code).toBe(0);
    const report = againJson.json() as {
      skills: { skipped: { path: string; reason: string }[] };
    };
    expect(readFileSync(skillPath, 'utf8')).toBe(edited);
    expect(report.skills.skipped).toContainEqual({
      path: '.claude/skills/coop-plan',
      reason: 'changed by hand since it was installed — kept; reinstall by removing the folder',
    });

    const againText = await coop(dir, 'connect');
    expect(againText.code).toBe(0);
    expect(againText.out).toContain('Skills:');
    expect(againText.out).toContain('= .claude/skills/coop-plan (changed by hand');
  });

  it('shows indented per-file diff in report when an untouched skill updates on reconnect', async () => {
    const dir = repo('updated-skill');
    const fakeHome = env['HOME'] as string;
    mkdirSync(join(fakeHome, '.claude'), { recursive: true });
    commitAll(dir);

    const src = join(base, 'skill-src');
    cpSync(ownSkillsDir(), src, { recursive: true });

    await connectProject({ cwd: dir, env, skillsSourceDir: src });
    const planFile = join(src, 'coop-plan', 'SKILL.md');
    writeFileSync(
      planFile,
      readFileSync(planFile, 'utf8').replace(
        'Prefer several independent',
        'Always prefer several independent',
      ),
      'utf8',
    );

    const report = await connectProject({ cwd: dir, env, skillsSourceDir: src });
    expect(report.skills.changed.map((c) => c.path)).toEqual(['.claude/skills/coop-plan']);
    const text = formatReport(report);
    expect(text).toContain('Skills:');
    expect(text).toContain('  ~ .claude/skills/coop-plan');
    expect(text).toContain('- - **Prefer several independent');
    expect(text).toContain('+ - **Always prefer several independent');
  });

  it('installs no skills and says so when no agent tool is detected', async () => {
    const dir = repo('no-tools');
    commitAll(dir);

    const res = await coop(dir, 'connect');
    expect(res.code).toBe(0);
    expect(existsSync(join(dir, '.coop', 'skills.lock.json'))).toBe(false);
    expect(res.out).toContain('Skills: none installed (no agent tools detected)');

    const resJson = await coop(dir, 'connect', '--json');
    expect(resJson.code).toBe(0);
    expect(resJson.json()).toMatchObject({
      skills: { created: [], changed: [], skipped: [] },
    });
  });
});
