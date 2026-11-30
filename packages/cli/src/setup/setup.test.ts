import {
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
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ownSkillsDir, skillFormatProblems } from '@cooperationai/adapters';
import type { Io } from '../io.js';
import { run } from '../run.js';
import { CONNECT_SKILL_NAME, removeMcpEntry } from './setup.js';

let base: string;
let fakeHome: string;
let env: NodeJS.ProcessEnv;

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'coop-setup-'));
  fakeHome = join(base, 'fake-home');
  mkdirSync(fakeHome, { recursive: true });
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

async function coop(...args: string[]) {
  let out = '';
  let err = '';
  const io: Io = {
    cwd: base,
    env,
    stdout: (t) => (out += t),
    stderr: (t) => (err += t),
    now: () => new Date('2026-11-30T11:00:00Z'),
  };
  const code = await run(args, io);
  return { code, out, err, json: () => JSON.parse(out) as Record<string, unknown> };
}

function tree(dir: string): Record<string, string> {
  const files: Record<string, string> = {};
  if (!existsSync(dir)) return files;
  const walk = (d: string) => {
    for (const name of readdirSync(d).sort()) {
      const full = join(d, name);
      const rel = relative(dir, full).replaceAll('\\', '/');
      if (statSync(full).isDirectory()) walk(full);
      else files[rel] = readFileSync(full, 'utf8');
    }
  };
  walk(dir);
  return files;
}

describe('coop-connect global skill', () => {
  it('passes Agent Skills format check and covers PL/EN triggers, connect, report, and plan offer', () => {
    const skillDir = join(ownSkillsDir(), CONNECT_SKILL_NAME);
    expect(skillFormatProblems(skillDir)).toEqual([]);
    const text = readFileSync(join(skillDir, 'SKILL.md'), 'utf8');
    expect(text).toContain('Podłącz CooperationAI do tego projektu');
    expect(text).toContain('Connect CooperationAI to this project');
    expect(text).toContain('https://github.com/');
    expect(text).toContain('connect');
    expect(text).toContain('coop-plan');
  });
});

describe('coop setup (CA-15)', () => {
  it('installs global coop-connect skill per detected tool and running setup twice changes nothing (DoD)', async () => {
    mkdirSync(join(fakeHome, '.claude'), { recursive: true });
    mkdirSync(join(fakeHome, '.gemini', 'config'), { recursive: true });
    mkdirSync(join(fakeHome, '.codex'), { recursive: true });
    mkdirSync(join(fakeHome, '.config', 'opencode'), { recursive: true });

    const first = await coop('setup', '--json');
    expect(first.code).toBe(0);
    const firstJson = first.json() as {
      mode: string;
      agents: string[];
      created: string[];
      changed: string[];
      skipped: { path: string; reason: string }[];
    };
    expect(firstJson.mode).toBe('install');
    expect(firstJson.agents).toEqual(['Claude Code', 'Antigravity', 'Codex', 'OpenCode']);
    const expected = [
      '.claude/skills/coop-connect',
      '.gemini/config/skills/coop-connect',
      '.agents/skills/coop-connect',
      '.config/opencode/skills/coop-connect',
    ];
    expect(firstJson.created).toEqual(expected);
    for (const rel of expected) {
      expect(existsSync(join(fakeHome, rel, 'SKILL.md'))).toBe(true);
    }

    // Second run changes nothing (byte for byte identical).
    const snapshotBefore = tree(base);
    const second = await coop('setup', '--json');
    expect(second.code).toBe(0);
    const secondJson = second.json() as {
      created: string[];
      changed: string[];
      skipped: { path: string; reason: string }[];
    };
    expect(secondJson.created).toEqual([]);
    expect(secondJson.changed).toEqual([]);
    expect(secondJson.skipped).toEqual(expected.map((path) => ({ path, reason: 'up to date' })));
    expect(tree(base)).toEqual(snapshotBefore);
  });

  it('installs optional global MCP entries with --mcp and undoes everything cleanly with --remove', async () => {
    mkdirSync(join(fakeHome, '.claude'), { recursive: true });
    mkdirSync(join(fakeHome, '.codex'), { recursive: true });
    mkdirSync(join(fakeHome, '.config', 'opencode'), { recursive: true });

    // Owner already has custom entries in .claude.json and .codex/config.toml.
    write(
      join(fakeHome, '.claude.json'),
      JSON.stringify({ mcpServers: { other: { command: 'other-mcp', args: [] } } }, null, 2) + '\n',
    );
    write(
      join(fakeHome, '.codex', 'config.toml'),
      'model = "o3"\n\n[mcp_servers.other]\ncommand = "other"\nargs = []\n',
    );

    const installed = await coop('setup', '--mcp', '--json');
    expect(installed.code).toBe(0);

    const claudeJson = JSON.parse(readFileSync(join(fakeHome, '.claude.json'), 'utf8')) as {
      mcpServers: Record<string, unknown>;
    };
    expect(claudeJson.mcpServers['other']).toEqual({ command: 'other-mcp', args: [] });
    expect(claudeJson.mcpServers['cooperationai']).toEqual({ command: 'coop', args: ['mcp'] });

    const codexToml = readFileSync(join(fakeHome, '.codex', 'config.toml'), 'utf8');
    expect(codexToml).toContain('[mcp_servers.other]');
    expect(codexToml).toContain('[mcp_servers.cooperationai]');

    const opencodeJson = JSON.parse(
      readFileSync(join(fakeHome, '.config', 'opencode', 'opencode.json'), 'utf8'),
    ) as { mcp: { servers: Record<string, unknown> } };
    expect(opencodeJson.mcp.servers['cooperationai']).toEqual({
      type: 'local',
      command: ['coop', 'mcp'],
    });

    // Running --mcp a second time changes nothing.
    const snapshotBefore = tree(base);
    const again = await coop('setup', '--mcp', '--json');
    expect(again.code).toBe(0);
    expect(tree(base)).toEqual(snapshotBefore);

    // --remove removes the global skills and ONLY our MCP entries, preserving owner entries.
    const removed = await coop('setup', '--remove', '--json');
    expect(removed.code).toBe(0);
    const removedJson = removed.json() as { mode: string; removed: string[] };
    expect(removedJson.mode).toBe('remove');
    expect(existsSync(join(fakeHome, '.claude', 'skills', 'coop-connect'))).toBe(false);
    expect(existsSync(join(fakeHome, '.agents', 'skills', 'coop-connect'))).toBe(false);
    expect(existsSync(join(fakeHome, '.config', 'opencode', 'skills', 'coop-connect'))).toBe(false);

    const claudeAfter = JSON.parse(readFileSync(join(fakeHome, '.claude.json'), 'utf8')) as {
      mcpServers: Record<string, unknown>;
    };
    expect(claudeAfter.mcpServers['other']).toEqual({ command: 'other-mcp', args: [] });
    expect(claudeAfter.mcpServers['cooperationai']).toBeUndefined();

    const codexAfter = readFileSync(join(fakeHome, '.codex', 'config.toml'), 'utf8');
    expect(codexAfter).toContain('[mcp_servers.other]');
    expect(codexAfter).not.toContain('[mcp_servers.cooperationai]');
  });

  it('keeps a hand-edited global coop-connect skill untouched during setup and --remove', async () => {
    mkdirSync(join(fakeHome, '.claude'), { recursive: true });
    expect((await coop('setup')).code).toBe(0);

    const skillFile = join(fakeHome, '.claude', 'skills', 'coop-connect', 'SKILL.md');
    const custom = `${readFileSync(skillFile, 'utf8')}\n<!-- owner custom line -->\n`;
    writeFileSync(skillFile, custom, 'utf8');

    const removeRes = await coop('setup', '--remove', '--json');
    expect(removeRes.code).toBe(0);
    expect(readFileSync(skillFile, 'utf8')).toBe(custom);
    expect((removeRes.json() as { skipped: { path: string }[] }).skipped).toContainEqual(
      expect.objectContaining({ path: '.claude/skills/coop-connect' }),
    );
  });

  it('does nothing and says so when no agent tools are detected', async () => {
    const res = await coop('setup');
    expect(res.code).toBe(0);
    expect(res.out).toContain('no agent tools detected');
  });

  it('removeMcpEntry refuses commented JSON instead of stripping comments', () => {
    const res = removeMcpEntry('{ // comment\n "mcpServers": {} }\n', 'json-mcpServers');
    expect(res.kind).toBe('refused');
  });
});
