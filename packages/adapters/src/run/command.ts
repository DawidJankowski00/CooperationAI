/**
 * Headless CLI command specifications per CooperationAI adapter (main plan §13, CA-30).
 *
 * Every adapter receives its prompt on **stdin** rather than as a command-line argument, so
 * multi-paragraph prompts and untrusted task titles never get truncated or interpreted by
 * `cmd.exe` when an agent is installed as an npm `.cmd` shim on Windows:
 * - `claude -p` (reads prompt from stdin)
 * - `gemini -p` (reads prompt from stdin)
 * - `codex exec -` (`-` reads prompt from stdin)
 * - `opencode run` (reads prompt from stdin)
 * - `agy -p` (Antigravity CLI headless print flag; accepts piped stdin)
 *
 * Permission flags are NEVER added by default (Q6): only flags explicitly configured by the
 * owner in `.coop/config.json` (`runs.permissionFlags[adapterId]`) are passed.
 */

export interface HeadlessSpec {
  readonly adapterId: string;
  readonly command: string;
  /** Fixed subcommand / flags before stdin prompt, e.g. `['-p']` or `['exec', '-']`. */
  readonly baseArgs: readonly string[];
}

export const HEADLESS_SPECS: Readonly<Record<string, HeadlessSpec>> = {
  'claude-code': {
    adapterId: 'claude-code',
    command: 'claude',
    baseArgs: ['-p'],
  },
  'gemini-cli': {
    adapterId: 'gemini-cli',
    command: 'gemini',
    baseArgs: ['-p'],
  },
  codex: {
    adapterId: 'codex',
    command: 'codex',
    baseArgs: ['exec', '-'],
  },
  opencode: {
    adapterId: 'opencode',
    command: 'opencode',
    baseArgs: ['run'],
  },
  antigravity: {
    adapterId: 'antigravity',
    command: 'agy',
    baseArgs: ['-p'],
  },
};

export interface BuildHeadlessOptions {
  /** Role prompt delivered to the CLI agent on stdin. */
  prompt: string;
  /** Owner-configured permission flags (default: none). */
  permissionFlags?: readonly string[];
  /** Override executable path (used by tests with a fake agent executable). */
  commandOverride?: string;
}

export interface BuiltHeadlessCommand {
  adapterId: string;
  command: string;
  args: string[];
  stdin: string;
}

const CONTROL_CHARS = /[\r\n\0]/;

/** Characters that are unsafe to pass through `cmd.exe /d /c` on Windows. */
export const UNSAFE_CMD_ARG = /["%!^&|<>\r\n\0]/;

/** Returns true when `adapterId` has a headless CLI command specification. */
export function adapterSupportsHeadless(adapterId: string): boolean {
  return Object.hasOwn(HEADLESS_SPECS, adapterId.trim().toLowerCase());
}

/**
 * Builds the headless CLI invocation `{ command, args, stdin }` for `adapterId`.
 * Throws if `adapterId` is unsupported or any permission flag contains control characters.
 */
export function buildHeadlessCommand(
  adapterId: string,
  options: BuildHeadlessOptions,
): BuiltHeadlessCommand {
  const key = adapterId.trim().toLowerCase();
  const spec = HEADLESS_SPECS[key];
  if (!spec) {
    throw new Error(`Adapter "${adapterId}" does not have a headless CLI command.`);
  }
  const flags: string[] = [];
  for (const raw of options.permissionFlags ?? []) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (CONTROL_CHARS.test(trimmed)) {
      throw new Error(`Permission flag for "${key}" must not contain control characters.`);
    }
    flags.push(trimmed);
  }
  return {
    adapterId: spec.adapterId,
    command: options.commandOverride?.trim() || spec.command,
    args: [...flags, ...spec.baseArgs],
    stdin: options.prompt,
  };
}
