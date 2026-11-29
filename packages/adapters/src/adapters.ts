import type { AgentAdapter } from './types.js';

/*
 * Paths checked against each tool's official documentation on 2026-11-29 (links in `docs`).
 * Adding a tool means adding an entry here, nothing else.
 */

export const claudeCode: AgentAdapter = {
  id: 'claude-code',
  label: 'Claude Code',
  defaultFamily: 'claude',
  commands: ['claude'],
  installPaths: { win32: ['.local/bin/claude.exe'], default: ['.local/bin/claude'] },
  configDirs: ['.claude'],
  instructionFiles: ['CLAUDE.md'],
  importsWithAt: true,
  projectSkills: '.claude/skills',
  userSkills: '.claude/skills',
  mcp: {
    format: 'json-mcpServers',
    projectFiles: ['.mcp.json'],
    userFile: '.claude.json',
    note: 'Claude Code asks once before it uses the servers of a project .mcp.json.',
  },
  rulesCopy: null,
  sessionHookFile: '.claude/settings.local.json',
  docs: [
    'https://code.claude.com/docs/en/memory',
    'https://code.claude.com/docs/en/skills',
    'https://code.claude.com/docs/en/mcp',
    'https://code.claude.com/docs/en/hooks',
    'https://code.claude.com/docs/en/settings',
  ],
};

export const geminiCli: AgentAdapter = {
  id: 'gemini-cli',
  label: 'Gemini CLI',
  defaultFamily: 'gemini',
  commands: ['gemini'],
  installPaths: {},
  // ~/.gemini is shared with Antigravity, so it says nothing about Gemini CLI.
  configDirs: [],
  instructionFiles: ['GEMINI.md'],
  importsWithAt: true,
  projectSkills: '.gemini/skills',
  userSkills: '.gemini/skills',
  mcp: {
    format: 'json-mcpServers',
    projectFiles: ['.gemini/settings.json'],
    userFile: '.gemini/settings.json',
  },
  rulesCopy: null,
  sessionHookFile: null,
  docs: [
    'https://geminicli.com/docs/cli/gemini-md/',
    'https://geminicli.com/docs/cli/skills/',
    'https://geminicli.com/docs/tools/mcp-server/',
  ],
  note: 'Gemini CLI was replaced by the Antigravity CLI (agy) on 2026-06-18; it still works with these files.',
};

export const antigravity: AgentAdapter = {
  id: 'antigravity',
  label: 'Antigravity',
  defaultFamily: null,
  commands: ['agy'],
  installPaths: {
    win32: ['AppData/Local/agy/bin/agy.exe', 'AppData/Local/Programs/antigravity/Antigravity.exe'],
    default: ['.local/bin/agy'],
  },
  configDirs: ['.gemini/config', '.gemini/antigravity'],
  instructionFiles: ['AGENTS.md', 'GEMINI.md'],
  importsWithAt: false,
  projectSkills: '.agents/skills',
  userSkills: '.gemini/config/skills',
  mcp: {
    format: 'json-mcpServers',
    projectFiles: ['.agents/mcp_config.json'],
    userFile: '.gemini/config/mcp_config.json',
  },
  rulesCopy: '.agents/rules/coop.md',
  sessionHookFile: null,
  docs: [
    'https://antigravity.google/docs/rules',
    'https://antigravity.google/docs/customization-discovery',
    'https://antigravity.google/docs/skills',
    'https://antigravity.google/docs/mcp',
    'https://antigravity.google/docs/getting-started',
  ],
};

export const codex: AgentAdapter = {
  id: 'codex',
  label: 'Codex',
  defaultFamily: 'gpt',
  commands: ['codex'],
  installPaths: {},
  configDirs: ['.codex'],
  instructionFiles: ['AGENTS.md'],
  importsWithAt: false,
  projectSkills: '.agents/skills',
  userSkills: '.agents/skills',
  mcp: {
    format: 'codex-toml',
    projectFiles: ['.codex/config.toml'],
    userFile: '.codex/config.toml',
    note: 'Codex reads a project .codex/config.toml only in a project the owner marked as trusted.',
  },
  rulesCopy: null,
  sessionHookFile: null,
  docs: [
    'https://learn.chatgpt.com/docs/agent-configuration/agents-md',
    'https://learn.chatgpt.com/docs/build-skills',
    'https://learn.chatgpt.com/docs/extend/mcp?surface=cli',
  ],
};

export const opencode: AgentAdapter = {
  id: 'opencode',
  label: 'OpenCode',
  defaultFamily: null,
  commands: ['opencode'],
  installPaths: { win32: ['AppData/Local/Programs/@opencodedesktop/OpenCode.exe'] },
  configDirs: ['.config/opencode'],
  instructionFiles: ['AGENTS.md'],
  importsWithAt: false,
  projectSkills: '.opencode/skills',
  userSkills: '.config/opencode/skills',
  mcp: {
    format: 'opencode',
    projectFiles: ['opencode.json', 'opencode.jsonc', '.opencode/opencode.json'],
    userFile: '.config/opencode/opencode.json',
  },
  rulesCopy: null,
  sessionHookFile: null,
  docs: [
    'https://opencode.ai/docs/rules',
    'https://opencode.ai/docs/skills',
    'https://opencode.ai/docs/mcp-servers',
    'https://opencode.ai/docs/config',
  ],
};

/** Every adapter, in the order reports list them. */
export const ADAPTERS: readonly AgentAdapter[] = [
  claudeCode,
  geminiCli,
  antigravity,
  codex,
  opencode,
];

export function adapterById(id: string): AgentAdapter | undefined {
  return ADAPTERS.find((a) => a.id === id);
}
