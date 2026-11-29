/** How one agent tool keeps its MCP servers (main plan §8). */
export type McpFormat =
  /** `{ "mcpServers": { "<name>": { "command", "args" } } }` — Claude Code, Gemini CLI, Antigravity. */
  | 'json-mcpServers'
  /** `{ "mcp": { "servers": { "<name>": { "type": "local", "command": [...] } } } }` — OpenCode. */
  | 'opencode'
  /** `[mcp_servers.<name>]` with `command` and `args` — Codex `config.toml`. */
  | 'codex-toml';

export interface McpLocation {
  format: McpFormat;
  /**
   * Project file(s), relative to the project root. The first existing one is edited; when none
   * exists the first is created.
   */
  projectFiles: readonly string[];
  /** The user-level file, relative to the home folder (shown by `doctor`, never written here). */
  userFile: string | null;
  /** Something the owner should know about the project file (e.g. Codex needs a trusted project). */
  note?: string;
}

export interface AgentAdapter {
  /** Agent tool id, as in task files (`claude-code`, `antigravity`, …). */
  id: string;
  label: string;
  /** The model family the tool always runs, or null when the session declares it. */
  defaultFamily: string | null;
  /** Commands on PATH that show the tool is installed. */
  commands: readonly string[];
  /** Install locations without a command on PATH, relative to the home folder (per platform). */
  installPaths: Readonly<Partial<Record<NodeJS.Platform | 'default', readonly string[]>>>;
  /**
   * User config folders (relative to the home folder) that show the tool is used here even without
   * a command on PATH (desktop apps).
   */
  configDirs: readonly string[];
  /** Root files the tool reads at the start of a session, in its order of preference. */
  instructionFiles: readonly string[];
  /** Whether the instruction file can import another file with `@path`. */
  importsWithAt: boolean;
  /** Project skill folder (relative to the project root) CooperationAI installs skills into. */
  projectSkills: string;
  /** User skill folder (relative to the home folder). */
  userSkills: string;
  mcp: McpLocation;
  /** A copy of the short rules the tool loads on its own (Antigravity `.agents/rules/coop.md`). */
  rulesCopy: string | null;
  /** Optional session-start hook file (Claude Code), relative to the project root. */
  sessionHookFile: string | null;
  /** Official documentation the paths above were checked against (CA-14). */
  docs: readonly string[];
  /** Shown by `doctor`, e.g. that a tool was replaced by another. */
  note?: string;
}

/** How agents' MCP configs start the CooperationAI MCP server. */
export interface McpServerCommand {
  command: string;
  args: readonly string[];
}

/** The name of CooperationAI's entry in every MCP config. Entries with other names are never touched. */
export const MCP_SERVER_NAME = 'cooperationai';

/** `coop mcp` (CA-24) — the `cooperationai` package's command. */
export const DEFAULT_MCP_COMMAND: McpServerCommand = { command: 'coop', args: ['mcp'] };
