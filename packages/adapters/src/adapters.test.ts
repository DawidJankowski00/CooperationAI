import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { KNOWN_TOOLS, NEVER_BREAK, writeRootFiles, writeRulesFile } from '@cooperationai/core';
import {
  ADAPTERS,
  adapterById,
  antigravity,
  claudeCode,
  codex,
  detectAdapters,
  doctor,
  formatDoctor,
  geminiCli,
  hasMcpEntry,
  mergeCodexToml,
  mergeJsonConfig,
  mergeSessionHook,
  opencode,
  writeAgentConfigs,
  type AgentAdapter,
} from './index.js';

const temps: string[] = [];
function temp(): string {
  const dir = mkdtempSync(join(tmpdir(), 'coop-adapters-'));
  temps.push(dir);
  return dir;
}
afterEach(() => {
  while (temps.length) rmSync(temps.pop() as string, { recursive: true, force: true });
});

function put(root: string, rel: string, text: string) {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), text, 'utf8');
}
const get = (root: string, rel: string) => readFileSync(join(root, rel), 'utf8');
const server = { command: 'coop', args: ['mcp'] };

describe('adapter definitions', () => {
  it('cover the five tools of the plan, agree with the core on model families and cite docs', () => {
    expect(ADAPTERS.map((a) => a.id)).toEqual([
      'claude-code',
      'gemini-cli',
      'antigravity',
      'codex',
      'opencode',
    ]);
    for (const adapter of ADAPTERS) {
      expect(KNOWN_TOOLS[adapter.id]?.family ?? null).toBe(adapter.defaultFamily);
      expect(adapter.docs.length).toBeGreaterThan(0);
      for (const url of adapter.docs) expect(url).toMatch(/^https:\/\//);
      expect(adapterById(adapter.id)).toBe(adapter);
    }
  });

  it('use the documented paths', () => {
    expect(claudeCode.mcp.projectFiles).toEqual(['.mcp.json']);
    expect(geminiCli.mcp.projectFiles).toEqual(['.gemini/settings.json']);
    expect(antigravity.mcp.projectFiles).toEqual(['.agents/mcp_config.json']);
    expect(antigravity.rulesCopy).toBe('.agents/rules/coop.md');
    expect(codex.mcp.projectFiles).toEqual(['.codex/config.toml']);
    expect(opencode.mcp.format).toBe('opencode');
    expect(codex.projectSkills).toBe('.agents/skills');
  });
});

describe('JSON MCP configs', () => {
  const owner = `{
    "mcpServers": {
        "github": { "command": "gh-mcp", "args": ["--stdio"] }
    },
    "theme": "dark"
}
`;

  it('adds the entry and keeps every other key, its order and the indentation', () => {
    const result = mergeJsonConfig(owner, 'json-mcpServers', server);
    expect(result.kind).toBe('write');
    if (result.kind !== 'write') return;
    const parsed = JSON.parse(result.text) as Record<string, Record<string, unknown>>;
    expect(Object.keys(parsed)).toEqual(['mcpServers', 'theme']);
    expect(parsed['mcpServers']?.['github']).toEqual({ command: 'gh-mcp', args: ['--stdio'] });
    expect(parsed['mcpServers']?.['cooperationai']).toEqual({ command: 'coop', args: ['mcp'] });
    expect(result.text).toContain('\n    "mcpServers"');
  });

  it('is idempotent, updates only its own entry and keeps CRLF', () => {
    const first = mergeJsonConfig(owner.replaceAll('\n', '\r\n'), 'json-mcpServers', server);
    if (first.kind !== 'write') throw new Error('expected a write');
    expect(first.text).toContain('\r\n');
    expect(mergeJsonConfig(first.text, 'json-mcpServers', server)).toEqual({ kind: 'unchanged' });
    const moved = mergeJsonConfig(first.text, 'json-mcpServers', {
      command: 'C:/tools/coop.cmd',
      args: ['mcp'],
    });
    if (moved.kind !== 'write') throw new Error('expected a write');
    expect(moved.updated).toBe(true);
    expect(JSON.parse(moved.text).mcpServers.github).toEqual({
      command: 'gh-mcp',
      args: ['--stdio'],
    });
  });

  it('refuses JSON with comments or the wrong shape instead of rewriting it', () => {
    expect(mergeJsonConfig('{ // mine\n}', 'json-mcpServers', server).kind).toBe('refused');
    expect(mergeJsonConfig('[]', 'json-mcpServers', server).kind).toBe('refused');
    expect(mergeJsonConfig('{"mcpServers": []}', 'json-mcpServers', server).kind).toBe('refused');
  });

  it('writes OpenCode servers under mcp.servers as a local command array', () => {
    const created = mergeJsonConfig(null, 'opencode', server);
    if (created.kind !== 'write') throw new Error('expected a write');
    expect(JSON.parse(created.text)).toEqual({
      $schema: 'https://opencode.ai/config.json',
      mcp: { servers: { cooperationai: { type: 'local', command: ['coop', 'mcp'] } } },
    });
    expect(hasMcpEntry(created.text, 'opencode')).toBe(true);
    expect(hasMcpEntry(created.text, 'json-mcpServers')).toBe(false);
  });
});

describe('Codex config.toml', () => {
  const owner = `model = "gpt-5"

[mcp_servers.docs]
command = "docs-mcp"

# profile used at work
[profiles.work]
model = "o4"
`;

  it('appends its table and keeps every other line byte for byte', () => {
    const result = mergeCodexToml(owner, server);
    if (result.kind !== 'write') throw new Error('expected a write');
    expect(result.text.startsWith(owner)).toBe(true);
    expect(result.text).toContain(
      '[mcp_servers.cooperationai]\ncommand = "coop"\nargs = ["mcp"]\n',
    );
    expect(mergeCodexToml(result.text, server)).toEqual({ kind: 'unchanged' });
  });

  it('replaces its own table with sub-tables, leaving the tables around it', () => {
    const before = `[mcp_servers.cooperationai]
command = "old"
args = []

[mcp_servers.cooperationai.env]
X = "1"

# profile used at work
[profiles.work]
model = "o4"
`;
    const result = mergeCodexToml(before, { command: 'coop', args: ['mcp', '--project', 'C:\\p'] });
    if (result.kind !== 'write') throw new Error('expected a write');
    expect(result.text).toBe(`[mcp_servers.cooperationai]
command = "coop"
args = ["mcp", "--project", "C:\\\\p"]

# profile used at work
[profiles.work]
model = "o4"
`);
  });

  it('refuses an entry written in another form', () => {
    expect(mergeCodexToml('[mcp_servers]\ncooperationai = { command = "x" }\n', server).kind).toBe(
      'refused',
    );
    expect(mergeCodexToml('mcp_servers.cooperationai.command = "x"\n', server).kind).toBe(
      'refused',
    );
  });
});

describe('Claude Code session hook', () => {
  it('adds SessionStart next to the owner hooks, once, and updates its own command', () => {
    const owner = JSON.stringify({
      permissions: { allow: ['Bash(ls:*)'] },
      hooks: {
        SessionStart: [{ matcher: 'startup', hooks: [{ type: 'command', command: 'echo hi' }] }],
      },
    });
    const added = mergeSessionHook(owner, 'claude-code');
    if (added.kind !== 'write') throw new Error('expected a write');
    const parsed = JSON.parse(added.text);
    expect(parsed.permissions).toEqual({ allow: ['Bash(ls:*)'] });
    expect(parsed.hooks.SessionStart).toEqual([
      { matcher: 'startup', hooks: [{ type: 'command', command: 'echo hi' }] },
      { hooks: [{ type: 'command', command: 'coop board --mine claude-code --brief' }] },
    ]);
    expect(mergeSessionHook(added.text, 'claude-code')).toEqual({ kind: 'unchanged' });
    const renamed = mergeSessionHook(added.text, 'claude-code-2');
    if (renamed.kind !== 'write') throw new Error('expected a write');
    expect(JSON.parse(renamed.text).hooks.SessionStart).toHaveLength(2);
    expect(renamed.text).toContain('coop board --mine claude-code-2 --brief');
  });
});

/** An owner's existing config per tool, with one server of their own. */
const OWNER_CONFIG: Record<string, [string, string]> = {
  'claude-code': ['.mcp.json', '{"mcpServers":{"mine":{"command":"mine"}}}\n'],
  'gemini-cli': [
    '.gemini/settings.json',
    '{"theme":"x","mcpServers":{"mine":{"command":"mine"}}}\n',
  ],
  antigravity: ['.agents/mcp_config.json', '{"mcpServers":{"mine":{"command":"mine"}}}\n'],
  codex: ['.codex/config.toml', '[mcp_servers.mine]\ncommand = "mine"\n'],
  opencode: ['opencode.json', '{"mcp":{"servers":{"mine":{"type":"local","command":["mine"]}}}}\n'],
};

describe.each(ADAPTERS.map((a) => [a.id, a] as [string, AgentAdapter]))(
  'writeAgentConfigs — %s',
  (id, adapter) => {
    it('creates the config in an empty project, then changes nothing on a second run', async () => {
      const root = temp();
      const first = await writeAgentConfigs(root, [adapter]);
      const mcpRel = adapter.mcp.projectFiles[0] as string;
      expect(first.created).toContain(mcpRel);
      expect(first.excludes).toEqual(first.created);
      expect(hasMcpEntry(get(root, mcpRel), adapter.mcp.format)).toBe(true);
      const second = await writeAgentConfigs(root, [adapter]);
      expect(second.created).toEqual([]);
      expect(second.changed).toEqual([]);
    });

    it("merges into the owner's config: their server stays, nothing is excluded", async () => {
      const root = temp();
      const [rel, text] = OWNER_CONFIG[id] as [string, string];
      put(root, rel, text);
      const report = await writeAgentConfigs(root, [adapter]);
      expect(report.changed).toEqual([`${rel} (MCP entry added)`]);
      expect(report.excludes).not.toContain(rel);
      const after = get(root, rel);
      expect(hasMcpEntry(after, adapter.mcp.format)).toBe(true);
      expect(after).toContain('"mine"');
      if (adapter.mcp.format === 'codex-toml') expect(after.startsWith(text)).toBe(true);
      if (id === 'gemini-cli') expect(JSON.parse(after).theme).toBe('x');
    });
  },
);

describe('writeAgentConfigs — files it must not rewrite', () => {
  it('leaves a commented OpenCode config and a foreign rules file byte for byte', async () => {
    const root = temp();
    const jsonc = '{\n  // my servers\n  "mcp": {}\n}\n';
    put(root, 'opencode.jsonc', jsonc);
    put(root, '.agents/rules/coop.md', '---\ntrigger: manual\n---\nmine\n');
    const report = await writeAgentConfigs(root, [opencode, antigravity]);
    expect(get(root, 'opencode.jsonc')).toBe(jsonc);
    expect(get(root, '.agents/rules/coop.md')).toBe('---\ntrigger: manual\n---\nmine\n');
    expect(report.skipped.map((s) => s.path)).toEqual(['opencode.jsonc', '.agents/rules/coop.md']);
  });

  it('writes the Antigravity rules copy as an always-on rule with every rule', async () => {
    const root = temp();
    await writeAgentConfigs(root, [antigravity], { rulesPath: 'C:\\dev\\app\\.coop\\AGENTS.md' });
    const copy = get(root, '.agents/rules/coop.md');
    expect(copy.startsWith('---\ntrigger: always_on\n')).toBe(true);
    expect(copy).toContain('Read `C:/dev/app/.coop/AGENTS.md` first');
    expect(copy).toContain(`It has ${NEVER_BREAK.length} rules`);
    for (const rule of NEVER_BREAK) expect(copy).toContain(rule);
  });

  it('adds the Claude Code hook only when asked', async () => {
    const root = temp();
    await writeAgentConfigs(root, [claudeCode]);
    expect(() => get(root, '.claude/settings.local.json')).toThrow();
    const report = await writeAgentConfigs(root, [claudeCode], { sessionHook: true });
    expect(report.created).toEqual(['.claude/settings.local.json']);
    expect(get(root, '.claude/settings.local.json')).toContain('coop board --mine claude-code');
  });
});

describe('detection', () => {
  it('finds tools by command on PATH and Antigravity by its install folder', () => {
    const bin = temp();
    const home = temp();
    writeFileSync(join(bin, 'claude.cmd'), '@echo off\r\n');
    writeFileSync(join(bin, 'codex'), '');
    put(home, 'AppData/Local/agy/bin/agy.exe', '');
    const found = detectAdapters({
      env: { PATH: bin, PATHEXT: '.CMD;.EXE' },
      platform: 'win32',
      home,
    });
    expect(found.map((d) => [d.adapter.id, d.how])).toEqual([
      ['claude-code', 'command claude'],
      ['antigravity', '~/AppData/Local/agy/bin/agy.exe'],
      ['codex', 'command codex'],
    ]);
    expect(detectAdapters({ env: { PATH: bin }, platform: 'linux', home })).toHaveLength(1);
  });

  it('finds desktop apps without a command by their install or config folder', () => {
    const home = temp();
    put(home, 'AppData/Local/Programs/@opencodedesktop/OpenCode.exe', '');
    mkdirSync(join(home, '.claude'));
    mkdirSync(join(home, '.gemini'));
    const found = detectAdapters({ env: { PATH: '' }, platform: 'win32', home });
    // ~/.gemini alone is shared by Gemini CLI and Antigravity, so neither is claimed from it.
    expect(found.map((d) => [d.adapter.id, d.how])).toEqual([
      ['claude-code', 'config folder ~/.claude'],
      ['opencode', '~/AppData/Local/Programs/@opencodedesktop/OpenCode.exe'],
    ]);
  });
});

describe('doctor', () => {
  it('reports what is missing in a bare project', () => {
    const root = temp();
    const report = doctor(root, { home: temp(), env: { PATH: '' } });
    expect(report.rules.status).toBe('missing');
    const claude = report.adapters.find((a) => a.id === 'claude-code');
    expect(claude?.installed).toBeNull();
    expect(claude?.checks.map((c) => [c.what, c.status])).toEqual([
      ['instruction file', 'missing'],
      ['MCP server', 'missing'],
      ['session hook (optional)', 'info'],
      ['project skills', 'info'],
    ]);
  });

  it('is all green after the rules, root files and agent configs are written', async () => {
    const root = temp();
    await writeRulesFile(root, {
      name: 'App',
      prefix: 'AP',
      tasksDir: '.coop/tasks',
      planFile: '.coop/plan.md',
    });
    await writeRootFiles(root, { rulesPath: '.coop/AGENTS.md', touchExisting: true });
    await writeAgentConfigs(root, ADAPTERS, { sessionHook: true });
    put(root, '.claude/skills/coop-workflow/SKILL.md', '---\nname: coop-workflow\n---\n');
    const report = doctor(root, { home: temp(), env: { PATH: '' } });
    expect(report.rules.status).toBe('ok');
    for (const adapter of report.adapters)
      for (const check of adapter.checks)
        if (check.what !== 'project skills')
          expect([adapter.id, check.what, check.status]).toEqual([adapter.id, check.what, 'ok']);
    const text = formatDoctor(report);
    expect(text).toContain('Antigravity — not found on this machine');
    expect(text).toContain('✔ project skills: 1 skill(s)');
    expect(text).toContain('trusted');
  });

  it("flags an owner's AGENTS.md that does not point to the rules", () => {
    const root = temp();
    put(root, 'AGENTS.md', '# my own rules\n');
    const codexReport = doctor(root, { adapters: [codex], home: temp(), env: { PATH: '' } });
    expect(codexReport.adapters[0]?.checks[0]?.status).toBe('problem');
  });
});
