import { existsSync, readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import {
  parseProjectConfig,
  projectConfigPath,
  type ProjectConfig,
} from '../config/project-config.js';
import type { WorkMode } from '../config/work-mode.js';
import { CoopError } from '../project/project.js';
import { withFileLock, writeFileAtomic } from '../tasks/files.js';

export interface AgentTaskApproval {
  /** Every task an agent creates is `proposed` until the owner accepts it. */
  requireApproval?: boolean;
  /** The first plan of a project (created while there are no tasks) is always proposed. */
  requireApprovalForFirstPlan?: boolean;
}

/** Changes keys of `.coop/config.json` under its lock; every other key stays as the owner wrote it. */
async function changeConfig(
  root: string,
  change: (raw: Record<string, unknown>) => void,
): Promise<ProjectConfig> {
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
    change(raw);
    const text = `${JSON.stringify(raw, null, 2)}\n`;
    const checked = parseProjectConfig(text, path);
    if (!checked.ok) throw new CoopError('usage', checked.reason);
    await writeFileAtomic(path, text);
    return checked.config;
  });
}

/** Sets how strict the work on a project is (CA-46). The owner's decision, never an agent's. */
export async function setWorkMode(root: string, mode: WorkMode): Promise<WorkMode> {
  const config = await changeConfig(root, (raw) => {
    raw['workMode'] = mode;
  });
  return config.workMode;
}

/** Changes the setting "tasks created by agents need my approval" in `.coop/config.json`. */
export async function setAgentTaskApproval(
  root: string,
  change: AgentTaskApproval,
): Promise<ProjectConfig['agentTasks']> {
  const config = await changeConfig(root, (raw) => {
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
  });
  return config.agentTasks;
}
