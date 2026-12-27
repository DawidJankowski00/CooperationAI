import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import {
  antigravity,
  detectAdapters,
  formatSkillsReport,
  installOwnSkills,
  isOurRulesCopy,
  renderRulesCopy,
  writeAgentConfigs,
  type SkillsReport,
} from '@cooperationai/adapters';
import {
  appendEvent,
  ensureGitExcludes,
  eventsLogPath,
  findLoadedTask,
  loadProjectState,
  readWorktreesDir,
  RULES_FILE,
  updateTaskFile,
  worktreesFolder,
  writeFileAtomic,
  writeRootFiles,
  type Project,
} from '@cooperationai/core';
import { isGitTracked } from '../connect/connect.js';
import { CliError, EXIT } from '../io.js';

export interface WorktreeOptions {
  taskId: string;
  /** `<type>/<name>`, without the task id; default `feat/<title as a name>`. */
  branch?: string;
  /** The branch to start from; default the main checkout's current branch. */
  base?: string;
  env?: NodeJS.ProcessEnv;
  now: Date;
}

export interface WorktreeReport {
  taskId: string;
  path: string;
  branch: string;
  base: string;
  rules: string;
  stubs: string[];
  configs: {
    created: string[];
    changed: string[];
    skipped: { path: string; reason: string }[];
  };
  skills: Pick<SkillsReport, 'created' | 'changed' | 'skipped'>;
  skipped: { path: string; reason: string }[];
}

const BRANCH = /^[a-z]+\/[a-z0-9][a-z0-9-]*$/;

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  }).trim();

const nameOf = (title: string) =>
  title
    .toLowerCase()
    .replaceAll('ł', 'l')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '') || 'task';

/**
 * Creates the worktree of a task next to the main checkout (`<repo>-wt/<id>`), or in the folder
 * the owner chose (`<folder>/<repo>-wt/<id>`, CA-45), on a new branch,
 * with stubs that point to the rules in the main checkout by absolute path (`.coop/` does not
 * exist in worktrees), excluded from git, and records branch and worktree in the task file.
 */
export async function createTaskWorktree(
  project: Project,
  options: WorktreeOptions,
): Promise<WorktreeReport> {
  const loaded = findLoadedTask(loadProjectState(project), options.taskId);
  const id = loaded.task.id;
  const branch = options.branch ?? `feat/${nameOf(loaded.task.title)}`;
  if (!BRANCH.test(branch)) {
    throw new CliError(
      EXIT.usage,
      `--branch must look like feat/progress-view (type/name, lower case), not "${branch}".`,
    );
  }
  if (branch.toLowerCase().includes(id.toLowerCase())) {
    throw new CliError(EXIT.usage, `Name the branch after the work, without the task id (${id}).`);
  }
  try {
    git(project.root, 'show-ref', '--verify', '--quiet', `refs/heads/${branch}`);
    throw new CliError(EXIT.refused, `The branch ${branch} already exists: pick another name.`);
  } catch (error) {
    if (error instanceof CliError) throw error;
  }
  // The owner may have chosen another folder for this project on this machine (CA-45).
  const chosen = await readWorktreesDir(project.root, { env: options.env ?? process.env });
  const path = join(worktreesFolder(project.root, chosen), id);
  if (existsSync(path))
    throw new CliError(EXIT.refused, `${path} already exists (the task has a worktree).`);
  let base = options.base;
  if (!base) {
    try {
      base = git(project.root, 'symbolic-ref', '--short', 'HEAD');
    } catch {
      throw new CliError(
        EXIT.refused,
        'HEAD is detached: pass --base <branch> to choose where the new branch starts.',
      );
    }
  }

  try {
    git(project.root, 'worktree', 'add', '--quiet', path, '-b', branch, base);
  } catch (error) {
    throw new CliError(
      EXIT.refused,
      `git worktree add failed: ${(error as { stderr?: string }).stderr?.trim() || String(error)}`,
    );
  }

  const rules = join(project.root, RULES_FILE).replaceAll('\\', '/');
  const files = await writeRootFiles(path, { rulesPath: rules, touchExisting: false });
  const toExclude = files.stubs.map((f) => `/${f}`);
  const isTracked = (relPath: string) => isGitTracked(path, relPath);
  let trackedRulesCopySkipped: { path: string; reason: string } | null = null;
  // Antigravity's `.agents/rules/coop.md` copy with the absolute rules path (like the stubs).
  if (antigravity.rulesCopy) {
    if (isTracked(antigravity.rulesCopy)) {
      trackedRulesCopySkipped = {
        path: antigravity.rulesCopy,
        reason: 'tracked by git — left untouched (update by hand if you want CooperationAI there)',
      };
    } else {
      const copyFile = join(path, antigravity.rulesCopy);
      const existing = existsSync(copyFile) ? readFileSync(copyFile, 'utf8') : null;
      if (existing === null || isOurRulesCopy(existing)) {
        await mkdir(dirname(copyFile), { recursive: true });
        await writeFileAtomic(copyFile, renderRulesCopy(rules));
        if (existing === null) toExclude.push(`/${antigravity.rulesCopy}`);
      }
    }
  }
  // Write MCP configs and install CooperationAI's own skills for detected tools
  // (without creating `.coop/` in the worktree).
  const env = options.env ?? process.env;
  const home = env['HOME'] ?? env['USERPROFILE'];
  const detectedAdapters = detectAdapters({
    env,
    ...(home ? { home } : {}),
  });
  let configs: WorktreeReport['configs'] = { created: [], changed: [], skipped: [] };
  let skills: Pick<SkillsReport, 'created' | 'changed' | 'skipped'> = {
    created: [],
    changed: [],
    skipped: [],
  };
  if (detectedAdapters.length > 0) {
    const adapters = detectedAdapters.map((d) => d.adapter);
    const agentConfigs = await writeAgentConfigs(path, adapters, {
      rulesPath: rules,
      isTracked,
    });
    configs = {
      created: agentConfigs.created,
      changed: agentConfigs.changed,
      skipped: agentConfigs.skipped,
    };
    toExclude.push(...agentConfigs.excludes.map((f) => `/${f}`));

    const skillsReport = await installOwnSkills(path, adapters, { writeLock: false });
    skills = {
      created: skillsReport.created,
      changed: skillsReport.changed,
      skipped: skillsReport.skipped,
    };
    toExclude.push(...skillsReport.excludes);
  }
  if (
    trackedRulesCopySkipped &&
    !configs.skipped.some((s) => s.path === trackedRulesCopySkipped.path)
  ) {
    configs.skipped.push(trackedRulesCopySkipped);
  }
  // The exclude file is shared by every worktree of the repository.
  await ensureGitExcludes(project.root, toExclude);

  await updateTaskFile(loaded.file, (document) => {
    document.set('branch', branch);
    document.set('worktree', path);
  });
  await appendEvent(eventsLogPath(project.root), {
    at: options.now.toISOString(),
    type: 'note',
    actor: 'coop',
    task_id: id,
    note: `worktree ${path} on ${branch} (from ${base})`,
  });
  return {
    taskId: id,
    path,
    branch,
    base,
    rules,
    stubs: files.stubs,
    configs,
    skills,
    skipped: files.skipped,
  };
}

export function formatWorktreeReport(r: WorktreeReport): string {
  const configEntries = [
    ...r.configs.created.map((p) => `  + ${p}`),
    ...r.configs.changed.map((p) => `  ~ ${p}`),
    ...r.configs.skipped.map((s) => `  = ${s.path} (${s.reason})`),
  ];
  const configLines = configEntries.length
    ? ['Agent configs:', ...configEntries]
    : ['Agent configs: none written (no agent tools detected)'];
  const formattedSkills = formatSkillsReport({ ...r.skills, excludes: [] });
  const skillsLines = formattedSkills
    ? ['Skills:', ...formattedSkills.split('\n').map((l) => `  ${l}`)]
    : ['Skills: none installed (no agent tools detected)'];
  return [
    `Worktree for ${r.taskId}: ${r.path}`,
    `Branch: ${r.branch} (from ${r.base}). Recorded in the task file.`,
    r.stubs.length
      ? `Rules for agents: ${r.stubs.join(', ')} point to ${r.rules}`
      : `Rules: ${r.rules}`,
    ...configLines,
    ...skillsLines,
    ...r.skipped.map((s) => `Kept: ${s.path} — ${s.reason}`),
    `Open your agent in ${r.path} and work only there.`,
    '',
  ].join('\n');
}
