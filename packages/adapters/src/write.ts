import { existsSync, readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { RULES_FILE, writeFileAtomic, type FileReport } from '@cooperationai/core';
import { mergeMcpConfig, type MergeResult } from './mcp-config.js';
import { isOurRulesCopy, renderRulesCopy } from './rules-copy.js';
import { mergeSessionHook } from './session-hook.js';
import { DEFAULT_MCP_COMMAND, type AgentAdapter, type McpServerCommand } from './types.js';

export interface WriteAgentConfigOptions {
  /** How the MCP configs start the server (default `coop mcp`). */
  server?: McpServerCommand;
  /** How the rules copy names the rules file: `.coop/AGENTS.md`, or an absolute path in a worktree. */
  rulesPath?: string;
  /** Also add Claude Code's optional `SessionStart` hook (`coop board --mine <agent>`). */
  sessionHook?: boolean;
  /**
   * Returns true when `relPath` is tracked by git (CA-34). Tracked agent configs are never
   * modified in place so `git status` and Merge stay clean; the report tells the owner what to add.
   */
  isTracked?: (relPath: string) => boolean;
}

export interface AgentConfigReport extends FileReport {
  /** Files this run created — local files the caller adds to `.git/info/exclude`. */
  excludes: string[];
}

const read = (file: string) => (existsSync(file) ? readFileSync(file, 'utf8') : null);
const slash = (path: string) => path.replaceAll('\\', '/');

async function apply(
  root: string,
  rel: string,
  current: string | null,
  result: MergeResult,
  report: AgentConfigReport,
  label: string,
  trackedHint: string,
  isTracked?: (relPath: string) => boolean,
): Promise<void> {
  if (result.kind === 'refused') {
    report.skipped.push({ path: rel, reason: result.reason });
    return;
  }
  if (result.kind === 'unchanged') {
    report.skipped.push({ path: rel, reason: `${label} already there` });
    return;
  }
  if (current !== null && isTracked?.(rel)) {
    report.skipped.push({
      path: rel,
      reason: `tracked by git — left untouched (${trackedHint})`,
    });
    return;
  }
  const file = join(root, rel);
  await mkdir(dirname(file), { recursive: true });
  await writeFileAtomic(file, result.text);
  if (current === null) {
    report.created.push(rel);
    report.excludes.push(rel);
  } else {
    report.changed.push(`${rel} (${label} ${result.updated ? 'updated' : 'added'})`);
  }
}

/**
 * Writes, for each adapter, what its tool needs in the project besides the root instruction files
 * (core `writeRootFiles`): CooperationAI's MCP entry, Antigravity's rules copy and, when asked,
 * Claude Code's session hook. Existing files are merged — other entries and settings are never
 * changed — and files CooperationAI cannot merge safely are reported as skipped, untouched.
 */
export async function writeAgentConfigs(
  root: string,
  adapters: readonly AgentAdapter[],
  options: WriteAgentConfigOptions = {},
): Promise<AgentConfigReport> {
  const report: AgentConfigReport = { created: [], changed: [], skipped: [], excludes: [] };
  const server = options.server ?? DEFAULT_MCP_COMMAND;
  const rulesPath = slash(options.rulesPath ?? RULES_FILE);
  const done = new Set<string>();

  for (const adapter of adapters) {
    const mcpRel =
      adapter.mcp.projectFiles.find((f) => existsSync(join(root, f))) ??
      adapter.mcp.projectFiles[0];
    // Two tools sharing one file (none today) would be merged once.
    if (mcpRel && !done.has(mcpRel)) {
      done.add(mcpRel);
      const current = read(join(root, mcpRel));
      await apply(
        root,
        mcpRel,
        current,
        mergeMcpConfig(current, adapter.mcp.format, server),
        report,
        'MCP entry',
        `add "${server.command} ${server.args.join(' ')}" by hand or run "coop setup --mcp"`,
        options.isTracked,
      );
    }

    if (adapter.rulesCopy) {
      const rel = adapter.rulesCopy;
      const current = read(join(root, rel));
      const text = renderRulesCopy(rulesPath);
      const result: MergeResult =
        current === null
          ? { kind: 'write', text, updated: false }
          : !isOurRulesCopy(current)
            ? { kind: 'refused', reason: 'not written by CooperationAI — kept as it is' }
            : current === text
              ? { kind: 'unchanged' }
              : { kind: 'write', text, updated: true };
      await apply(
        root,
        rel,
        current,
        result,
        report,
        'rules copy',
        'update by hand if you want CooperationAI there',
        options.isTracked,
      );
    }

    if (options.sessionHook && adapter.sessionHookFile) {
      const rel = adapter.sessionHookFile;
      const current = read(join(root, rel));
      await apply(
        root,
        rel,
        current,
        mergeSessionHook(current, adapter.id),
        report,
        'session hook',
        'update by hand if you want CooperationAI there',
        options.isTracked,
      );
    }
  }
  return report;
}
