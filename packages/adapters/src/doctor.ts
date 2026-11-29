import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { RULES_FILE, RULES_VERSION, rulesFileVersion } from '@cooperationai/core';
import { ADAPTERS } from './adapters.js';
import { detectAdapter, type DetectOptions } from './detect.js';
import { hasMcpEntry } from './mcp-config.js';
import { isOurRulesCopy } from './rules-copy.js';
import { hasSessionHook } from './session-hook.js';
import type { AgentAdapter } from './types.js';

/** `ok` found as expected; `missing` not there yet; `problem` there but wrong; `info` optional. */
export type CheckStatus = 'ok' | 'missing' | 'problem' | 'info';

export interface DoctorCheck {
  what: string;
  /** What the adapter expects, e.g. the file path. */
  expects: string;
  status: CheckStatus;
  found: string;
}

export interface AdapterDoctor {
  id: string;
  label: string;
  /** How the tool was found on this machine, or null. */
  installed: string | null;
  checks: DoctorCheck[];
  notes: string[];
}

export interface DoctorReport {
  rules: DoctorCheck;
  adapters: AdapterDoctor[];
}

export interface DoctorOptions extends DetectOptions {
  /** The rules path the instruction files point to (absolute in a worktree). */
  rulesPath?: string;
  adapters?: readonly AgentAdapter[];
}

const read = (file: string) => {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return null;
  }
};

function skillCount(dir: string): number | null {
  if (!existsSync(dir)) return null;
  try {
    return readdirSync(dir, { withFileTypes: true }).filter(
      (e) => e.isDirectory() && existsSync(join(dir, e.name, 'SKILL.md')),
    ).length;
  } catch {
    return null;
  }
}

function checkAdapter(root: string, adapter: AgentAdapter, options: DoctorOptions): AdapterDoctor {
  const home = options.home ?? homedir();
  const pointers = [
    RULES_FILE,
    ...(options.rulesPath ? [options.rulesPath.replaceAll('\\', '/')] : []),
  ];
  const checks: DoctorCheck[] = [];

  // Instruction file: one of the files the tool reads points to the rules.
  const files = adapter.instructionFiles.map((f) => ({ f, text: read(join(root, f)) }));
  const pointing = files.find((x) => x.text !== null && pointers.some((p) => x.text?.includes(p)));
  const present = files.find((x) => x.text !== null);
  checks.push({
    what: 'instruction file',
    expects: `${adapter.instructionFiles.join(' or ')} pointing to ${RULES_FILE}`,
    ...(pointing
      ? { status: 'ok', found: `${pointing.f} points to the rules` }
      : present
        ? {
            status: 'problem',
            found: `${present.f} does not point to the rules — run coop connect`,
          }
        : { status: 'missing', found: 'none' }),
  });

  // MCP entry.
  const mcpRel = adapter.mcp.projectFiles.find((f) => existsSync(join(root, f)));
  const mcpText = mcpRel ? read(join(root, mcpRel)) : null;
  checks.push({
    what: 'MCP server',
    expects: `"cooperationai" in ${adapter.mcp.projectFiles[0]}`,
    ...(mcpRel && mcpText !== null && hasMcpEntry(mcpText, adapter.mcp.format)
      ? { status: 'ok', found: `${mcpRel} has it` }
      : mcpRel
        ? { status: 'missing', found: `${mcpRel} has no "cooperationai" entry` }
        : { status: 'missing', found: 'no project MCP config' }),
  });
  if (adapter.mcp.userFile) {
    const userText = read(join(home, adapter.mcp.userFile));
    if (userText !== null && hasMcpEntry(userText, adapter.mcp.format))
      checks.push({
        what: 'MCP server (user)',
        expects: `~/${adapter.mcp.userFile}`,
        status: 'info',
        found: 'also configured for every project',
      });
  }

  if (adapter.rulesCopy) {
    const text = read(join(root, adapter.rulesCopy));
    checks.push({
      what: 'rules copy',
      expects: adapter.rulesCopy,
      ...(text === null
        ? { status: 'missing', found: 'none' }
        : isOurRulesCopy(text)
          ? { status: 'ok', found: 'present' }
          : { status: 'problem', found: 'a file not written by CooperationAI' }),
    });
  }

  if (adapter.sessionHookFile) {
    const text = read(join(root, adapter.sessionHookFile));
    checks.push({
      what: 'session hook (optional)',
      expects: `SessionStart in ${adapter.sessionHookFile}`,
      status: text !== null && hasSessionHook(text) ? 'ok' : 'info',
      found: text !== null && hasSessionHook(text) ? 'present' : 'off',
    });
  }

  const skills = skillCount(join(root, adapter.projectSkills));
  checks.push({
    what: 'project skills',
    expects: `${adapter.projectSkills}/<name>/SKILL.md`,
    status: skills ? 'ok' : 'info',
    found: skills === null ? 'no folder yet' : `${skills} skill(s)`,
  });

  const notes = [adapter.mcp.note, adapter.note].filter((n): n is string => Boolean(n));
  if (adapter.defaultFamily === null)
    notes.push('Runs several model families: each session says which one at coop_hello.');
  return {
    id: adapter.id,
    label: adapter.label,
    installed: detectAdapter(adapter, options),
    checks,
    notes,
  };
}

/** What each adapter expects in a project and what is there (`coop doctor`). Reads only. */
export function doctor(root: string, options: DoctorOptions = {}): DoctorReport {
  const text = read(join(root, RULES_FILE));
  const version = text === null ? null : rulesFileVersion(text);
  const rules: DoctorCheck = {
    what: 'rules file',
    expects: `${RULES_FILE} (rules version ${RULES_VERSION})`,
    ...(text === null
      ? { status: 'missing', found: 'none — run coop connect' }
      : version === null
        ? { status: 'problem', found: 'not written by CooperationAI' }
        : version < RULES_VERSION
          ? { status: 'problem', found: `version ${version} — run coop connect to update` }
          : { status: 'ok', found: `version ${version}` }),
  };
  return {
    rules,
    adapters: (options.adapters ?? ADAPTERS).map((a) => checkAdapter(root, a, options)),
  };
}

const MARK: Record<CheckStatus, string> = { ok: '✔', missing: '✘', problem: '!', info: '·' };

/** The report as text, one block per tool. */
export function formatDoctor(report: DoctorReport): string {
  const line = (c: DoctorCheck) =>
    `  ${MARK[c.status]} ${c.what}: ${c.found} (expects ${c.expects})`;
  const blocks = report.adapters.map((a) =>
    [
      `${a.label} — ${a.installed ? `installed (${a.installed})` : 'not found on this machine'}`,
      ...a.checks.map(line),
      ...a.notes.map((n) => `  note: ${n}`),
    ].join('\n'),
  );
  return [line(report.rules).trimStart(), '', ...blocks.flatMap((b) => [b, ''])].join('\n');
}
