import { existsSync, readFileSync } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  detectAdapters,
  hashSkill,
  hashSkillDir,
  MCP_SERVER_NAME,
  mergeMcpConfig,
  ownSkillsDir,
  readSkillFiles,
  type McpFormat,
  type McpServerCommand,
} from '@cooperationai/adapters';
import { getConfigDir, writeFileAtomic } from '@cooperationai/core';

export const CONNECT_SKILL_NAME = 'coop-connect';
const GLOBAL_MCP_SERVER: McpServerCommand = { command: 'coop', args: ['mcp'] };

export interface SetupOptions {
  env: NodeJS.ProcessEnv;
  /** Override user home folder (defaults to HOME / USERPROFILE / os.homedir()). */
  home?: string;
  /** Also add (or remove) the global MCP server entry per detected tool. */
  mcp?: boolean;
  /** Undo `coop setup`: remove installed global `coop-connect` skills and global MCP entries. */
  remove?: boolean;
  /** Optional override for the skill source folder (defaults to CooperationAI's `skills/`). */
  sourceDir?: string;
}

export interface SetupReport {
  mode: 'install' | 'remove';
  home: string;
  agents: string[];
  created: string[];
  changed: string[];
  removed: string[];
  skipped: { path: string; reason: string }[];
}

interface SetupState {
  version: 1;
  skillHash: string | null;
  skillPaths: string[];
  mcpFiles: { path: string; format: McpFormat }[];
}

function stateFilePath(env: NodeJS.ProcessEnv, home: string): string {
  return join(getConfigDir({ env, homeDir: home }), 'setup.json');
}

function readSetupState(file: string): SetupState {
  if (!existsSync(file)) return { version: 1, skillHash: null, skillPaths: [], mcpFiles: [] };
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as Partial<SetupState>;
    return {
      version: 1,
      skillHash: typeof parsed.skillHash === 'string' ? parsed.skillHash : null,
      skillPaths: Array.isArray(parsed.skillPaths) ? parsed.skillPaths : [],
      mcpFiles: Array.isArray(parsed.mcpFiles) ? parsed.mcpFiles : [],
    };
  } catch {
    return { version: 1, skillHash: null, skillPaths: [], mcpFiles: [] };
  }
}

async function writeSkillDir(files: ReadonlyMap<string, string>, target: string): Promise<void> {
  await rm(target, { recursive: true, force: true });
  for (const [name, text] of files) {
    const filePath = join(target, name);
    await mkdir(dirname(filePath), { recursive: true });
    await writeFileAtomic(filePath, text);
  }
}

function indentOf(text: string): string | number {
  const match = /\n([ \t]+)"/.exec(text);
  return match?.[1] ?? 2;
}

type RemoveMcpResult =
  { kind: 'write'; text: string } | { kind: 'unchanged' } | { kind: 'refused'; reason: string };

/** Removes only the `cooperationai` entry from a user MCP config, preserving all other entries. */
export function removeMcpEntry(current: string, format: McpFormat): RemoveMcpResult {
  if (format === 'codex-toml') {
    const eol = current.includes('\r\n') ? '\r\n' : '\n';
    const lines = current === '' ? [] : current.replace(/\r?\n$/, '').split(/\r?\n/);
    const header = `[mcp_servers.${MCP_SERVER_NAME}]`;
    const isOurs = (line: string) => {
      const t = line.trim();
      return t === header || t.startsWith(`[mcp_servers.${MCP_SERVER_NAME}.`);
    };
    const start = lines.findIndex((l) => l.trim() === header);
    if (start < 0) return { kind: 'unchanged' };
    let end = start + 1;
    while (end < lines.length) {
      const trimmed = (lines[end] as string).trim();
      if (trimmed.startsWith('[') && !isOurs(trimmed)) break;
      end++;
    }
    const kept = [...lines.slice(0, start), ...lines.slice(end)];
    // Collapse trailing blank lines left behind by removing the block.
    while (kept.length > 0 && (kept[kept.length - 1] as string).trim() === '') kept.pop();
    const text = kept.length > 0 ? kept.join(eol) + eol : '';
    return { kind: 'write', text };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(current);
  } catch {
    return {
      kind: 'refused',
      reason: 'not plain JSON (comments?) — remove the cooperationai entry by hand',
    };
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { kind: 'refused', reason: 'the file is not a JSON object' };
  }
  const root = parsed as Record<string, unknown>;
  let holder: Record<string, unknown> = root;
  let key = 'mcpServers';
  if (format === 'opencode') {
    const mcp = root['mcp'];
    if (typeof mcp !== 'object' || mcp === null || Array.isArray(mcp)) return { kind: 'unchanged' };
    holder = mcp as Record<string, unknown>;
    key = 'servers';
  }
  const servers = holder[key];
  if (typeof servers !== 'object' || servers === null || Array.isArray(servers)) {
    return { kind: 'unchanged' };
  }
  const map = servers as Record<string, unknown>;
  if (!(MCP_SERVER_NAME in map)) return { kind: 'unchanged' };
  Reflect.deleteProperty(map, MCP_SERVER_NAME);
  const eol = current.includes('\r\n') ? '\r\n' : '\n';
  const text = JSON.stringify(root, null, indentOf(current)).replaceAll('\n', eol) + eol;
  return { kind: 'write', text };
}

/**
 * Installs (or with `remove: true`, removes) the global `coop-connect` skill per detected agent
 * tool and optionally the global MCP entry (main plan §9.2, CA-15).
 * Idempotent: running setup twice changes nothing on disk.
 */
export async function setupMachine(options: SetupOptions): Promise<SetupReport> {
  const home = options.home ?? options.env['HOME'] ?? options.env['USERPROFILE'] ?? homedir();
  const sourceDir = options.sourceDir ?? ownSkillsDir();
  const detected = detectAdapters({ env: options.env, home });
  const adapters = detected.map((d) => d.adapter);

  const report: SetupReport = {
    mode: options.remove ? 'remove' : 'install',
    home,
    agents: adapters.map((a) => a.label),
    created: [],
    changed: [],
    removed: [],
    skipped: [],
  };

  const stateFile = stateFilePath(options.env, home);
  const prevState = readSetupState(stateFile);
  const sourceFiles = readSkillFiles(join(sourceDir, CONNECT_SKILL_NAME));
  const sourceHash = hashSkill(sourceFiles);

  if (options.remove) {
    const candidateSkillRels = new Set<string>([
      ...prevState.skillPaths,
      ...adapters.map((a) => `${a.userSkills}/${CONNECT_SKILL_NAME}`),
    ]);
    const remainingSkillPaths: string[] = [];

    for (const rel of [...candidateSkillRels].sort()) {
      const target = join(home, rel);
      if (!existsSync(target)) continue;
      const currentHash = hashSkillDir(target);
      const isOurs =
        currentHash === sourceHash ||
        (prevState.skillHash !== null &&
          prevState.skillPaths.includes(rel) &&
          currentHash === prevState.skillHash);
      if (isOurs) {
        await rm(target, { recursive: true, force: true });
        report.removed.push(rel);
      } else {
        report.skipped.push({
          path: rel,
          reason: 'changed by hand or not installed by CooperationAI — kept',
        });
        if (prevState.skillPaths.includes(rel)) remainingSkillPaths.push(rel);
      }
    }

    const mcpCandidates = new Map<string, McpFormat>();
    for (const entry of prevState.mcpFiles) mcpCandidates.set(entry.path, entry.format);
    for (const adapter of adapters) {
      if (adapter.mcp.userFile) mcpCandidates.set(adapter.mcp.userFile, adapter.mcp.format);
    }

    const remainingMcp: { path: string; format: McpFormat }[] = [];
    for (const [rel, format] of [...mcpCandidates].sort(([a], [b]) => a.localeCompare(b))) {
      const filePath = join(home, rel);
      if (!existsSync(filePath)) continue;
      const res = removeMcpEntry(readFileSync(filePath, 'utf8'), format);
      if (res.kind === 'write') {
        await writeFileAtomic(filePath, res.text);
        report.removed.push(`${rel} (MCP entry)`);
      } else if (res.kind === 'refused') {
        report.skipped.push({ path: rel, reason: res.reason });
        if (prevState.mcpFiles.some((m) => m.path === rel))
          remainingMcp.push({ path: rel, format });
      }
    }

    if (remainingSkillPaths.length === 0 && remainingMcp.length === 0) {
      if (existsSync(stateFile)) await rm(stateFile, { force: true });
    } else {
      const nextState: SetupState = {
        version: 1,
        skillHash: prevState.skillHash,
        skillPaths: remainingSkillPaths,
        mcpFiles: remainingMcp,
      };
      await mkdir(dirname(stateFile), { recursive: true });
      await writeFileAtomic(stateFile, `${JSON.stringify(nextState, null, 2)}\n`);
    }
    return report;
  }

  if (adapters.length === 0) {
    report.skipped.push({ path: CONNECT_SKILL_NAME, reason: 'no agent tools detected' });
    return report;
  }

  const nextSkillPaths = new Set<string>(prevState.skillPaths);
  const distinctSkillDirs = [...new Set(adapters.map((a) => a.userSkills))];

  for (const dirRel of distinctSkillDirs) {
    const rel = `${dirRel}/${CONNECT_SKILL_NAME}`;
    const target = join(home, rel);
    const currentHash = hashSkillDir(target);
    if (currentHash === null && !existsSync(target)) {
      await writeSkillDir(sourceFiles, target);
      report.created.push(rel);
      nextSkillPaths.add(rel);
    } else if (currentHash === sourceHash) {
      report.skipped.push({ path: rel, reason: 'up to date' });
      nextSkillPaths.add(rel);
    } else if (
      prevState.skillHash !== null &&
      prevState.skillPaths.includes(rel) &&
      currentHash === prevState.skillHash
    ) {
      await writeSkillDir(sourceFiles, target);
      report.changed.push(rel);
      nextSkillPaths.add(rel);
    } else {
      report.skipped.push({
        path: rel,
        reason: prevState.skillPaths.includes(rel)
          ? 'changed by hand since setup — kept'
          : 'a folder of this name that CooperationAI did not install — kept',
      });
    }
  }

  const nextMcpFiles = new Map<string, McpFormat>(
    prevState.mcpFiles.map((m) => [m.path, m.format]),
  );

  if (options.mcp) {
    const seenMcp = new Set<string>();
    for (const adapter of adapters) {
      const rel = adapter.mcp.userFile;
      if (!rel || seenMcp.has(rel)) continue;
      seenMcp.add(rel);
      const filePath = join(home, rel);
      const current = existsSync(filePath) ? readFileSync(filePath, 'utf8') : null;
      const merged = mergeMcpConfig(current, adapter.mcp.format, GLOBAL_MCP_SERVER);
      if (merged.kind === 'write') {
        await mkdir(dirname(filePath), { recursive: true });
        await writeFileAtomic(filePath, merged.text);
        if (current === null) report.created.push(`${rel} (MCP entry)`);
        else report.changed.push(`${rel} (MCP entry)`);
        nextMcpFiles.set(rel, adapter.mcp.format);
      } else if (merged.kind === 'unchanged') {
        report.skipped.push({ path: rel, reason: 'MCP entry already up to date' });
        nextMcpFiles.set(rel, adapter.mcp.format);
      } else {
        report.skipped.push({ path: rel, reason: merged.reason });
      }
    }
  }

  const nextState: SetupState = {
    version: 1,
    skillHash: sourceHash,
    skillPaths: [...nextSkillPaths].sort(),
    mcpFiles: [...nextMcpFiles.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([path, format]) => ({ path, format })),
  };
  const nextText = `${JSON.stringify(nextState, null, 2)}\n`;
  if (!existsSync(stateFile) || readFileSync(stateFile, 'utf8') !== nextText) {
    await mkdir(dirname(stateFile), { recursive: true });
    await writeFileAtomic(stateFile, nextText);
  }

  return report;
}

export function formatSetupReport(report: SetupReport): string {
  const heading =
    report.mode === 'remove'
      ? `Removed CooperationAI global setup (${report.home}).`
      : `Set up CooperationAI globally (${report.home}).`;
  const lines = [heading, ''];
  const list = (title: string, items: string[]) => {
    if (items.length) lines.push(`${title}:`, ...items.map((i) => `  ${i}`), '');
  };
  list('Created', report.created);
  list('Changed', report.changed);
  list('Removed', report.removed);
  list(
    'Kept as it is',
    report.skipped.map((s) => `${s.path} — ${s.reason}`),
  );
  lines.push(`Agent tools on this computer: ${report.agents.join(', ') || 'none detected'}`);
  if (report.mode === 'install' && report.agents.length > 0) {
    lines.push(
      '',
      'Next: paste "Connect CooperationAI to this project." (or "Podłącz CooperationAI do tego projektu.") into any agent chat.',
    );
  }
  lines.push('');
  return lines.join('\n');
}
