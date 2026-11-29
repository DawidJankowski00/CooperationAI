import { declareAgent, toolOf, type Actor, type AgentIdentity } from '@cooperationai/core';
import { CliError, EXIT } from './io.js';

/** The person using the page or the CLI without --as. */
export const ownerActor: Actor = { kind: 'owner' };

/**
 * The agent a command runs as: `--as` / `--family`, else COOP_AGENT / COOP_FAMILY. The family is
 * filled from tools that always run one (Claude Code → claude) and required for the others.
 */
export function resolveAgent(
  as: string | undefined,
  family: string | undefined,
  env: NodeJS.ProcessEnv,
): AgentIdentity {
  const id = as ?? env['COOP_AGENT'];
  if (!id)
    throw new CliError(
      EXIT.usage,
      'Say which agent you are: --as <agent> (e.g. --as claude-code) or COOP_AGENT.',
    );
  const result = declareAgent({
    id,
    tool: toolOf(id),
    session: 'cli',
    ...((family ?? env['COOP_FAMILY']) ? { family: family ?? env['COOP_FAMILY'] } : {}),
  });
  if (!result.ok) throw new CliError(EXIT.usage, result.reason);
  return result.agent;
}
