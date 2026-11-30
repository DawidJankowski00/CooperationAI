export interface HeadlessSpec {
  /** Adapter id (`claude-code`, `gemini-cli`, `codex`, `opencode`, `antigravity`). */
  adapterId: string;
  /** Default executable name on PATH. */
  command: string;
  /** Base subcommand/flag args before permission flags and prompt. */
  baseArgs: readonly string[];
  /** How the prompt is placed in argv (`after-flag` puts it right after `baseArgs`, e.g. `-p <prompt>`). */
  promptMode: 'after-base';
}

/**
 * Headless CLI invocation specs per adapter (main plan §8, §13).
 * No auto-approve or permission flags are included here — those are opt-in per agent by the owner (Q6).
 */
export const HEADLESS_SPECS: Readonly<Record<string, HeadlessSpec>> = {
  'claude-code': {
    adapterId: 'claude-code',
    command: 'claude',
    baseArgs: ['-p'],
    promptMode: 'after-base',
  },
  'gemini-cli': {
    adapterId: 'gemini-cli',
    command: 'gemini',
    baseArgs: ['-p'],
    promptMode: 'after-base',
  },
  codex: {
    adapterId: 'codex',
    command: 'codex',
    baseArgs: ['exec'],
    promptMode: 'after-base',
  },
  opencode: {
    adapterId: 'opencode',
    command: 'opencode',
    baseArgs: ['run'],
    promptMode: 'after-base',
  },
  antigravity: {
    adapterId: 'antigravity',
    command: 'agy',
    baseArgs: ['-p'],
    promptMode: 'after-base',
  },
};

export interface BuiltHeadlessCommand {
  adapterId: string;
  command: string;
  args: string[];
}

export interface BuildHeadlessOptions {
  prompt: string;
  /** Owner-chosen permission flags for this adapter (empty by default per Q6). */
  permissionFlags?: readonly string[];
  /** Override executable path/name (e.g. a fake agent executable in tests). */
  commandOverride?: string;
}

/**
 * Builds the headless CLI invocation (`command` + `args`, no shell) for an adapter.
 * Permission flags are placed before the base prompt args; none are added by default.
 */
export function buildHeadlessCommand(
  adapterId: string,
  options: BuildHeadlessOptions,
): BuiltHeadlessCommand {
  const spec = HEADLESS_SPECS[adapterId];
  if (!spec) {
    throw new Error(`Adapter "${adapterId}" does not have a headless CLI command.`);
  }
  const flags = (options.permissionFlags ?? []).map((f) => f.trim()).filter(Boolean);
  for (const flag of flags) {
    if (/[\0\r\n]/.test(flag)) {
      throw new Error(`Invalid permission flag for ${adapterId}: contains control characters.`);
    }
  }
  return {
    adapterId: spec.adapterId,
    command: options.commandOverride?.trim() || spec.command,
    args: [...flags, ...spec.baseArgs, options.prompt],
  };
}

export function adapterSupportsHeadless(adapterId: string): boolean {
  return adapterId in HEADLESS_SPECS;
}
