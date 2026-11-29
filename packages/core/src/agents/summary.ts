import type { Task } from '../tasks/schema.js';
import { claimsOf, type Claim, type Liveness, type Presence } from './claims.js';
import { defaultFamily, KNOWN_TOOLS, toolOf } from './identity.js';

export interface AgentCard {
  agentId: string;
  /** Name of the tool for the page, e.g. "Claude Code". */
  tool: string;
  /** Model family, when known (from hello, the task files or the tool). */
  family: string | null;
  model: string | null;
  liveness: Liveness;
  lastSeen: string | null;
  /** What the agent holds; empty when it is free. Normally one claim. */
  work: { taskId: string; title: string; activity: Claim['activity'] }[];
}

/**
 * One card per agent for the top of the progress page: everyone who said hello or holds a task,
 * busy agents first (in task order), then free ones by id.
 */
export function whoIsDoingWhat(tasks: readonly Task[], presence: Presence, now: Date): AgentCard[] {
  const titles = new Map(tasks.map((t) => [t.id, t.title]));
  const families = new Map<string, string>();
  for (const task of tasks) {
    if (task.author && task.author_family) families.set(task.author, task.author_family);
    if (task.reviewer && task.reviewer_family) families.set(task.reviewer, task.reviewer_family);
  }

  const cards = new Map<string, AgentCard>();
  const card = (agentId: string): AgentCard => {
    let found = cards.get(agentId);
    if (!found) {
      const entry = presence.get(agentId);
      const tool = entry?.agent.tool ?? toolOf(agentId);
      found = {
        agentId,
        tool: KNOWN_TOOLS[tool]?.label ?? tool,
        family: entry?.agent.family ?? families.get(agentId) ?? defaultFamily(tool),
        model: entry?.agent.model ?? null,
        liveness: presence.liveness(agentId, now),
        lastSeen: entry?.lastSeen ?? null,
        work: [],
      };
      cards.set(agentId, found);
    }
    return found;
  };

  for (const claim of claimsOf(tasks)) {
    card(claim.agentId).work.push({
      taskId: claim.taskId,
      title: titles.get(claim.taskId) ?? claim.taskId,
      activity: claim.activity,
    });
  }
  const busy = [...cards.values()];
  const free = presence
    .all()
    .filter((entry) => !cards.has(entry.agent.id))
    .map((entry) => card(entry.agent.id))
    .sort((a, b) => a.agentId.localeCompare(b.agentId));
  return [...busy, ...free];
}
