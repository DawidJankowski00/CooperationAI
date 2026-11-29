import { z } from 'zod';
import { agentIdSchema, familySchema } from '../tasks/schema.js';

/**
 * Agent tools CooperationAI knows. `family` is the model family the tool always runs; `null`
 * means the tool can run several families (Antigravity: Gemini or Claude; OpenCode: any), so the
 * session must say which one it runs.
 */
export const KNOWN_TOOLS: Readonly<Record<string, { family: string | null; label: string }>> = {
  'claude-code': { family: 'claude', label: 'Claude Code' },
  'claude-desktop': { family: 'claude', label: 'Claude desktop' },
  'gemini-cli': { family: 'gemini', label: 'Gemini CLI' },
  antigravity: { family: null, label: 'Antigravity' },
  codex: { family: 'gpt', label: 'Codex' },
  opencode: { family: null, label: 'OpenCode' },
};

/** The fixed model family of a tool, or null when the tool is unknown or runs several families. */
export function defaultFamily(tool: string | null | undefined): string | null {
  if (!tool) return null;
  return KNOWN_TOOLS[tool]?.family ?? null;
}

/**
 * Who an agent is in this session. `id` is what task files record as `author` / `reviewer`: the
 * tool name, or the tool name with a suffix when several sessions of one tool work at once
 * (`claude-code-2`).
 */
export interface AgentIdentity {
  id: string;
  tool: string;
  family: string;
  model: string | null;
  session: string;
}

const helloSchema = z.object({
  id: agentIdSchema.optional(),
  tool: agentIdSchema,
  family: familySchema.optional(),
  model: z.string().trim().min(1).max(100).optional(),
  session: z.string().trim().min(1).max(200),
});

export type Hello = z.input<typeof helloSchema>;

export type DeclareResult = { ok: true; agent: AgentIdentity } | { ok: false; reason: string };

/**
 * Checks what an agent declares at `hello` and fills the family from the tool when the tool has a
 * fixed one. A tool with a fixed family cannot claim another one (Claude Code is always `claude`);
 * a tool that runs several families must name it.
 */
export function declareAgent(hello: Hello): DeclareResult {
  const parsed = helloSchema.safeParse(hello);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      reason: `"${String(issue?.path[0] ?? 'hello')}" ${issue?.message ?? 'is invalid'}.`,
    };
  }
  const { tool, session } = parsed.data;
  const id = parsed.data.id ?? tool;
  if (id !== tool && !id.startsWith(`${tool}-`)) {
    return {
      ok: false,
      reason: `The agent id "${id}" must be "${tool}" or start with "${tool}-".`,
    };
  }
  const fixed = defaultFamily(tool);
  const declared = parsed.data.family;
  if (fixed && declared && declared !== fixed) {
    return {
      ok: false,
      reason: `${KNOWN_TOOLS[tool]?.label ?? tool} always runs ${fixed} models, not ${declared}.`,
    };
  }
  const family = declared ?? fixed;
  if (!family) {
    return {
      ok: false,
      reason: `${KNOWN_TOOLS[tool]?.label ?? tool} can run several model families: say which one this session runs (family).`,
    };
  }
  return { ok: true, agent: { id, tool, family, model: parsed.data.model ?? null, session } };
}

/** The tool part of an agent id: `claude-code-2` → `claude-code` (for known tools). */
export function toolOf(agentId: string): string {
  for (const tool of Object.keys(KNOWN_TOOLS)) {
    if (agentId === tool || agentId.startsWith(`${tool}-`)) return tool;
  }
  return agentId;
}
