/**
 * Headless CLI command specifications per CooperationAI adapter (main plan §13, CA-30, CA-40).
 *
 * The role prompt always travels on **stdin**, never on the command line, so a multi-paragraph
 * prompt and untrusted task titles are never cut or interpreted by `cmd.exe` when an agent is an
 * npm `.cmd` shim on Windows. An adapter is offered in "Start" only when its documentation shows
 * a headless command that takes the prompt that way (checked on 2026-11-30, CA-40):
 * - `claude-code`: `cat file | claude -p "query"`, stdin is read in non-interactive mode
 *   (https://code.claude.com/docs/en/headless). The query is a fixed sentence pointing at stdin.
 * - `gemini-cli`: `cat error.log | gemini -p "Explain why this failed"`
 *   (https://geminicli.com/docs/cli/headless/), same pattern.
 * - `codex`: `cat prompt.txt | codex exec -`, `-` reads the prompt from stdin
 *   (https://developers.openai.com/codex/noninteractive).
 * - `opencode`: not confirmed. https://opencode.ai/docs/cli/ documents `opencode run "<message>"`
 *   only, with no stdin.
 * - `antigravity`: not confirmed. https://antigravity.google/docs/cli/headless documents
 *   `agy -p "<text>"`; stdin only as `--input-format stream-json` events.
 *
 * Permission flags are NEVER added by default (Q6): only flags explicitly configured by the
 * owner in `.coop/config.json` (`runs.permissionFlags[adapterId]`) are passed.
 */

/**
 * Fixed query for CLIs whose docs show stdin as context for `-p "<query>"`. Plain words only: it
 * goes through `cmd.exe` for `.cmd` shims, so it must never contain `"%!^&|<>` or line breaks.
 */
export const STDIN_QUERY = 'Follow the instructions given on stdin';

export interface HeadlessSpec {
  readonly adapterId: string;
  readonly command: string;
  /** Fixed subcommand / flags before the stdin prompt, e.g. `['exec', '-']`. */
  readonly baseArgs: readonly string[];
  /** The documentation page this command was checked against. */
  readonly docUrl: string;
  /**
   * True only when the docs show this command taking the prompt on stdin. Unconfirmed adapters
   * are refused by "Start" (with `unconfirmedReason`) until a check confirms them.
   */
  readonly confirmed: boolean;
  readonly unconfirmedReason?: string;
}

export const HEADLESS_SPECS: Readonly<Record<string, HeadlessSpec>> = {
  'claude-code': {
    adapterId: 'claude-code',
    command: 'claude',
    baseArgs: ['-p', STDIN_QUERY],
    docUrl: 'https://code.claude.com/docs/en/headless',
    confirmed: true,
  },
  'gemini-cli': {
    adapterId: 'gemini-cli',
    command: 'gemini',
    baseArgs: ['-p', STDIN_QUERY],
    docUrl: 'https://geminicli.com/docs/cli/headless/',
    confirmed: true,
  },
  codex: {
    adapterId: 'codex',
    command: 'codex',
    baseArgs: ['exec', '-'],
    docUrl: 'https://developers.openai.com/codex/noninteractive',
    confirmed: true,
  },
  opencode: {
    adapterId: 'opencode',
    command: 'opencode',
    baseArgs: ['run'],
    docUrl: 'https://opencode.ai/docs/cli/',
    confirmed: false,
    unconfirmedReason:
      'its documentation does not show "opencode run" reading the prompt from stdin',
  },
  antigravity: {
    adapterId: 'antigravity',
    command: 'agy',
    baseArgs: ['-p'],
    docUrl: 'https://antigravity.google/docs/cli/headless',
    confirmed: false,
    unconfirmedReason:
      'its documentation shows "agy -p" taking the prompt as an argument, and stdin only as stream-json events',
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

/** Whether `adapterId` can be started headless, and why not (CA-40). */
export function headlessStatus(
  adapterId: string,
): { readonly startable: true } | { readonly startable: false; readonly reason: string } {
  const key = adapterId.trim().toLowerCase();
  const spec = Object.hasOwn(HEADLESS_SPECS, key) ? HEADLESS_SPECS[key] : undefined;
  if (!spec) return { startable: false, reason: 'it has no headless CLI command' };
  if (!spec.confirmed) {
    return {
      startable: false,
      reason: spec.unconfirmedReason ?? 'its headless command is not confirmed',
    };
  }
  return { startable: true };
}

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
