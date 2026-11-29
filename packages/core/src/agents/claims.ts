import { isMerged, type Task } from '../tasks/schema.js';
import type { AgentIdentity } from './identity.js';

/** A claim is never stored twice: it is read from the task files (author or reviewer fields). */
export interface Claim {
  taskId: string;
  agentId: string;
  role: 'author' | 'reviewer';
  /** What the agent does on the task, as the page says it. */
  activity: 'writing' | 'fixing' | 'reviewing';
}

/** The claims held in a set of tasks: authors of tasks in progress or repair, reviewers of reviews. */
export function claimsOf(tasks: readonly Task[]): Claim[] {
  const claims: Claim[] = [];
  for (const task of tasks) {
    if (isMerged(task) || task.kind === 'epic') continue;
    if ((task.status === 'in_progress' || task.status === 'repair') && task.author) {
      claims.push({
        taskId: task.id,
        agentId: task.author,
        role: 'author',
        activity: task.status === 'repair' ? 'fixing' : 'writing',
      });
    }
    if (task.status === 'review' && task.reviewer) {
      claims.push({
        taskId: task.id,
        agentId: task.reviewer,
        role: 'reviewer',
        activity: 'reviewing',
      });
    }
  }
  return claims;
}

/** A claim whose holder showed no sign of life for this long is stale (main plan §4.3 rule 2). */
export const STALE_AFTER_MS = 30 * 60 * 1000;

export type Liveness = 'active' | 'stale' | 'unknown';

export interface PresenceEntry {
  agent: AgentIdentity;
  /** ISO time of the last sign of life (hello or any MCP / CLI call). */
  lastSeen: string;
}

/**
 * The last sign of life of every agent: renewed by each call an agent makes, which is what keeps
 * its claims alive (the lease). Serialisable, so the server can keep it in `.coop/`.
 */
export class Presence {
  private readonly entries = new Map<string, PresenceEntry>();

  constructor(entries: readonly PresenceEntry[] = []) {
    for (const entry of entries) this.entries.set(entry.agent.id, entry);
  }

  /** Records a hello: the identity (it may change between sessions) and the time. */
  hello(agent: AgentIdentity, now: Date): void {
    this.entries.set(agent.id, { agent, lastSeen: now.toISOString() });
  }

  /** Renews the lease of a known agent. Returns false for an agent that never said hello. */
  touch(agentId: string, now: Date): boolean {
    const entry = this.entries.get(agentId);
    if (!entry) return false;
    entry.lastSeen = now.toISOString();
    return true;
  }

  get(agentId: string): PresenceEntry | undefined {
    return this.entries.get(agentId);
  }

  /**
   * `active` when seen within the lease, `stale` when not, `unknown` for an agent that never
   * said hello (it may work through files only, so it is not called stale).
   */
  liveness(agentId: string, now: Date, staleAfterMs = STALE_AFTER_MS): Liveness {
    const entry = this.entries.get(agentId);
    if (!entry) return 'unknown';
    return now.getTime() - Date.parse(entry.lastSeen) > staleAfterMs ? 'stale' : 'active';
  }

  all(): PresenceEntry[] {
    return [...this.entries.values()];
  }

  toJSON(): PresenceEntry[] {
    return this.all();
  }
}
