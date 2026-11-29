import { existsSync, readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { Presence, type PresenceEntry } from '../agents/claims.js';
import type { AgentIdentity } from '../agents/identity.js';
import { withFileLock, writeFileAtomic } from '../tasks/files.js';

/** `.coop/presence.json`: the last sign of life of every agent (the leases of their claims). */
export function presencePath(projectRoot: string): string {
  return join(projectRoot, '.coop', 'presence.json');
}

const entrySchema = z.object({
  agent: z.object({
    id: z.string(),
    tool: z.string(),
    family: z.string(),
    model: z.string().nullable(),
    session: z.string(),
  }),
  lastSeen: z.iso.datetime(),
});

/** Reads the presence file; a missing or broken file gives an empty presence (never throws). */
export function readPresence(projectRoot: string): Presence {
  const path = presencePath(projectRoot);
  if (!existsSync(path)) return new Presence();
  try {
    const parsed = z.array(entrySchema).safeParse(JSON.parse(readFileSync(path, 'utf8')));
    return new Presence(parsed.success ? (parsed.data as PresenceEntry[]) : []);
  } catch {
    return new Presence();
  }
}

/**
 * Records a sign of life: a hello (with the identity) or a renewal of the lease of an agent that
 * already said hello in this session. Written under the file's lock.
 */
export async function recordPresence(
  projectRoot: string,
  agent: AgentIdentity,
  now: Date,
  hello = false,
): Promise<void> {
  const path = presencePath(projectRoot);
  await mkdir(join(projectRoot, '.coop'), { recursive: true });
  await withFileLock(path, async () => {
    const presence = readPresence(projectRoot);
    if (hello || !presence.touch(agent.id, now)) presence.hello(agent, now);
    await writeFileAtomic(path, `${JSON.stringify(presence.toJSON(), null, 2)}\n`);
  });
}
