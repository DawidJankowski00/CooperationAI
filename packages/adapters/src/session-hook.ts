import type { MergeResult } from './mcp-config.js';

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** What the hook runs: the tasks waiting for this agent, added to the session's context. */
export function sessionHookCommand(agentId: string): string {
  return `coop board --mine ${agentId} --brief`;
}

/** Hooks CooperationAI wrote are recognised by their command, whatever agent id they name. */
const isOurs = (command: unknown) =>
  typeof command === 'string' && /^coop board --mine\b/.test(command.trim());

/**
 * Adds Claude Code's `SessionStart` hook (`{ hooks: { SessionStart: [{ hooks: [{ type: "command",
 * command }] }] } }`) to a settings file. Other settings and hooks stay as they are; a hook of ours
 * with another command is updated in place.
 */
export function mergeSessionHook(current: string | null, agentId: string): MergeResult {
  const command = sessionHookCommand(agentId);
  let root: Json = {};
  if (current !== null && current.trim() !== '') {
    let parsed: unknown;
    try {
      parsed = JSON.parse(current);
    } catch {
      return { kind: 'refused', reason: 'not plain JSON — CooperationAI does not rewrite it' };
    }
    if (!isObject(parsed)) return { kind: 'refused', reason: 'the file is not a JSON object' };
    root = parsed;
  }
  const hooks = root['hooks'] ?? {};
  if (!isObject(hooks)) return { kind: 'refused', reason: '"hooks" is not an object' };
  root['hooks'] = hooks;
  const groups = hooks['SessionStart'] ?? [];
  if (!Array.isArray(groups)) return { kind: 'refused', reason: '"SessionStart" is not a list' };
  hooks['SessionStart'] = groups;

  for (const group of groups) {
    if (!isObject(group) || !Array.isArray(group['hooks'])) continue;
    for (const hook of group['hooks'] as unknown[]) {
      if (!isObject(hook) || !isOurs(hook['command'])) continue;
      if (hook['command'] === command) return { kind: 'unchanged' };
      hook['command'] = command;
      return write(root, current, true);
    }
  }
  groups.push({ hooks: [{ type: 'command', command }] });
  return write(root, current, false);
}

function write(root: Json, current: string | null, updated: boolean): MergeResult {
  const eol = current?.includes('\r\n') ? '\r\n' : '\n';
  return {
    kind: 'write',
    text: JSON.stringify(root, null, 2).replaceAll('\n', eol) + eol,
    updated,
  };
}

/** Whether a settings text has our session hook (for `doctor`). */
export function hasSessionHook(text: string): boolean {
  try {
    const root: unknown = JSON.parse(text);
    const groups = isObject(root) && isObject(root['hooks']) ? root['hooks']['SessionStart'] : null;
    return (
      Array.isArray(groups) &&
      groups.some(
        (g) =>
          isObject(g) &&
          Array.isArray(g['hooks']) &&
          (g['hooks'] as unknown[]).some((h) => isObject(h) && isOurs(h['command'])),
      )
    );
  } catch {
    return false;
  }
}
