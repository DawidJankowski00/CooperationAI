import { MCP_SERVER_NAME, type McpFormat, type McpServerCommand } from './types.js';

/**
 * The result of merging CooperationAI's MCP entry into a config file's text: the new text, "already
 * there", or a refusal with the reason (the file is then left exactly as it was).
 */
export type MergeResult =
  | { kind: 'write'; text: string; updated: boolean }
  | { kind: 'unchanged' }
  | { kind: 'refused'; reason: string };

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The indentation a JSON file uses (two spaces when it cannot be told). */
function indentOf(text: string): string | number {
  const match = /\n([ \t]+)"/.exec(text);
  return match?.[1] ?? 2;
}

/** The entry CooperationAI keeps in a JSON config, by format. */
export function jsonEntry(format: 'json-mcpServers' | 'opencode', server: McpServerCommand): Json {
  return format === 'opencode'
    ? { type: 'local', command: [server.command, ...server.args] }
    : { command: server.command, args: [...server.args] };
}

/**
 * Adds or updates `cooperationai` in a JSON config (`mcpServers` or OpenCode's `mcp.servers`). Every
 * other key keeps its value and order; text that is not plain JSON (comments, JSONC) is refused
 * rather than rewritten without them.
 */
export function mergeJsonConfig(
  current: string | null,
  format: 'json-mcpServers' | 'opencode',
  server: McpServerCommand,
): MergeResult {
  const entry = jsonEntry(format, server);
  let root: Json;
  if (current === null || current.trim() === '') {
    root = format === 'opencode' ? { $schema: 'https://opencode.ai/config.json' } : {};
  } else {
    let parsed: unknown;
    try {
      parsed = JSON.parse(current);
    } catch {
      return {
        kind: 'refused',
        reason:
          'not plain JSON (comments?) — CooperationAI does not rewrite it; add the entry by hand',
      };
    }
    if (!isObject(parsed)) return { kind: 'refused', reason: 'the file is not a JSON object' };
    root = parsed;
  }

  // The object that holds the servers: `mcpServers`, or `mcp.servers` for OpenCode.
  let holder: Json = root;
  let key = 'mcpServers';
  if (format === 'opencode') {
    const mcp = root['mcp'] ?? {};
    if (!isObject(mcp)) return { kind: 'refused', reason: '"mcp" is not an object' };
    root['mcp'] = mcp;
    holder = mcp;
    key = 'servers';
  }
  const servers = holder[key] ?? {};
  if (!isObject(servers)) return { kind: 'refused', reason: `"${key}" is not an object` };
  holder[key] = servers;

  const before = servers[MCP_SERVER_NAME];
  if (before !== undefined && same(before, entry)) return { kind: 'unchanged' };
  servers[MCP_SERVER_NAME] = entry;
  const eol = current?.includes('\r\n') ? '\r\n' : '\n';
  const text =
    JSON.stringify(root, null, current ? indentOf(current) : 2).replaceAll('\n', eol) + eol;
  return { kind: 'write', text, updated: before !== undefined };
}

const tomlString = (value: string) => JSON.stringify(value);
const HEADER = `[mcp_servers.${MCP_SERVER_NAME}]`;

/** Codex's `[mcp_servers.cooperationai]` table. */
export function codexBlock(server: McpServerCommand): string[] {
  return [
    HEADER,
    `command = ${tomlString(server.command)}`,
    `args = [${server.args.map(tomlString).join(', ')}]`,
  ];
}

/**
 * Adds or replaces the `[mcp_servers.cooperationai]` table (with its sub-tables) in a Codex
 * `config.toml`; every other line stays byte for byte. An entry written in another form (inline
 * table, dotted keys) is refused rather than guessed at.
 */
export function mergeCodexToml(current: string | null, server: McpServerCommand): MergeResult {
  const text = current ?? '';
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text === '' ? [] : text.replace(/\r?\n$/, '').split(/\r?\n/);
  const block = codexBlock(server);
  const isOurs = (line: string) => {
    const t = line.trim();
    return t === HEADER || t.startsWith(`[mcp_servers.${MCP_SERVER_NAME}.`);
  };
  const start = lines.findIndex((l) => l.trim() === HEADER);
  if (start < 0) {
    if (
      new RegExp(`(^|[.\\s])${MCP_SERVER_NAME}\\s*=|mcp_servers\\.${MCP_SERVER_NAME}\\b`, 'm').test(
        text,
      )
    )
      return {
        kind: 'refused',
        reason: `"${MCP_SERVER_NAME}" is defined in a form CooperationAI does not edit — change it by hand`,
      };
    const base = lines.length ? [...lines, ''] : [];
    return { kind: 'write', text: [...base, ...block].join(eol) + eol, updated: false };
  }
  // Our table runs until the next table header that is not one of its sub-tables.
  let end = start + 1;
  while (end < lines.length) {
    const t = lines[end]?.trim() ?? '';
    if (t.startsWith('[') && !isOurs(t)) break;
    end++;
  }
  // Keep blank lines and comments that belong before the next table.
  while (end > start + 1 && /^\s*(#.*)?$/.test(lines[end - 1] ?? '')) end--;
  const existing = lines.slice(start, end);
  if (
    same(
      existing.map((l) => l.trim()),
      block,
    )
  )
    return { kind: 'unchanged' };
  const next = [...lines.slice(0, start), ...block, ...lines.slice(end)];
  return { kind: 'write', text: next.join(eol) + eol, updated: true };
}

export function mergeMcpConfig(
  current: string | null,
  format: McpFormat,
  server: McpServerCommand,
): MergeResult {
  return format === 'codex-toml'
    ? mergeCodexToml(current, server)
    : mergeJsonConfig(current, format, server);
}

/** Whether a config text already has CooperationAI's entry (for `doctor`). */
export function hasMcpEntry(text: string, format: McpFormat): boolean {
  if (format === 'codex-toml') return text.split(/\r?\n/).some((l) => l.trim() === HEADER);
  try {
    const root: unknown = JSON.parse(text);
    if (!isObject(root)) return false;
    const holder = format === 'opencode' ? root['mcp'] : root;
    const servers = isObject(holder)
      ? holder[format === 'opencode' ? 'servers' : 'mcpServers']
      : null;
    return isObject(servers) && MCP_SERVER_NAME in servers;
  } catch {
    return false;
  }
}
