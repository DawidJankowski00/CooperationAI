import { existsSync, readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import {
  parseProjectConfig,
  projectConfigPath,
  type ProjectConfig,
} from '../config/project-config.js';
import { CoopError } from '../project/project.js';
import { withFileLock, writeFileAtomic } from '../tasks/files.js';

export interface AgentTaskApproval {
  /** Every task an agent creates is `proposed` until the owner accepts it. */
  requireApproval?: boolean;
  /** The first plan of a project (created while there are no tasks) is always proposed. */
  requireApprovalForFirstPlan?: boolean;
}

/**
 * Changes the setting "tasks created by agents need my approval" in `.coop/config.json`. Only the
 * `agentTasks` keys change; every other key of the file stays as the owner wrote it.
 */
export async function setAgentTaskApproval(
  root: string,
  change: AgentTaskApproval,
): Promise<ProjectConfig['agentTasks']> {
  const path = projectConfigPath(root);
  await mkdir(dirname(path), { recursive: true });
  return withFileLock(path, async () => {
    let raw: Record<string, unknown> = {};
    if (existsSync(path)) {
      const text = readFileSync(path, 'utf8');
      const parsed = parseProjectConfig(text, path);
      if (!parsed.ok)
        throw new CoopError('refused', `${path} is not valid (${parsed.reason}); fix it first.`);
      raw = JSON.parse(text) as Record<string, unknown>;
    }
    const current =
      typeof raw['agentTasks'] === 'object' && raw['agentTasks'] !== null
        ? (raw['agentTasks'] as Record<string, unknown>)
        : {};
    raw['agentTasks'] = {
      ...current,
      ...(change.requireApproval !== undefined ? { requireApproval: change.requireApproval } : {}),
      ...(change.requireApprovalForFirstPlan !== undefined
        ? { requireApprovalForFirstPlan: change.requireApprovalForFirstPlan }
        : {}),
    };
    const text = `${JSON.stringify(raw, null, 2)}\n`;
    const checked = parseProjectConfig(text, path);
    if (!checked.ok) throw new CoopError('usage', checked.reason);
    await writeFileAtomic(path, text);
    return checked.config.agentTasks;
  });
}
