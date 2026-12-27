import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { basename, join, relative, resolve } from 'node:path';
import {
  detectAdapters,
  formatSkillsReport,
  installOwnSkills,
  writeAgentConfigs,
  type SkillsReport,
} from '@cooperationai/adapters';
import {
  ensureGitExcludes,
  writeRootFiles,
  writeRulesFile,
  detectStack,
  readRegistry,
  registerProject,
  writeFileAtomic,
  type RegistryOptions,
} from '@cooperationai/core';
import { CliError, EXIT } from '../io.js';

export interface ConnectOptions {
  /** A folder (default: the current one) or a git URL to clone. */
  target?: string;
  cwd: string;
  /** Where to clone a URL; required, so the owner confirms the place. */
  into?: string;
  /** Run `git init` in a folder that is not a repository yet. */
  initGit?: boolean;
  /** Task id prefix for a new project (default: from the folder name). */
  prefix?: string;
  /** Also add Claude Code's optional `SessionStart` hook (off by default). */
  hook?: boolean;
  /** Optional override for the skill source folder (used in tests). */
  skillsSourceDir?: string;
  env: NodeJS.ProcessEnv;
}

export interface ConnectReport {
  root: string;
  name: string;
  created: string[];
  changed: string[];
  skipped: { path: string; reason: string }[];
  skills: Pick<SkillsReport, 'created' | 'changed' | 'skipped'>;
  stack: string[];
  agents: string[];
  registry: { id: string; added: boolean };
}

const URL_LIKE = /^(https?|ssh|git|file):\/\/|^[\w.-]+@[\w.-]+:/;

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  }).trim();

/**
 * Returns true when `relPath` is tracked in git's index for `cwd`.
 * Falls back to `false` when `cwd` is not a git repository or git is unavailable,
 * letting callers write the config in place as before.
 */
export function isGitTracked(cwd: string, relPath: string): boolean {
  try {
    git(cwd, 'ls-files', '--error-unmatch', '--', relPath);
    return true;
  } catch {
    return false;
  }
}

/** `CooperationAI` → `CA`, `demo-shop` → `DS`, `api` → `AP`. */
export function prefixFor(name: string): string {
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter((w) => /[A-Za-z]/.test(w));
  const letters =
    words.length >= 2
      ? words
          .slice(0, 3)
          .map((w) => w[0])
          .join('')
      : (words[0] ?? 'T').slice(0, 2);
  const prefix = letters.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return /^[A-Z]/.test(prefix) ? prefix : `T${prefix}`;
}

/** The first paragraph of the README that is prose (no heading, badge, HTML or list). */
export function readmeDescription(root: string): string | null {
  const file = readdirSync(root).find((n) => /^readme(\.md|\.markdown|\.txt)?$/i.test(n));
  if (!file) return null;
  const paragraphs = readFileSync(join(root, file), 'utf8').split(/\r?\n\s*\r?\n/);
  for (const raw of paragraphs) {
    const text = raw.trim();
    if (!text || /^(#|!\[|\[!\[|<|[-*+] |\d+\. |```|>|\|)/.test(text)) continue;
    return text.replace(/\s+/g, ' ');
  }
  return null;
}

const TEMPLATE = `---
id: XX-NN
title:
area:
kind: task                # task | epic
parent:                   # epic id, e.g. XX-E1
origin: owner             # owner | agent:<agent id> | issue:<n>
status: todo              # proposed | todo | in_progress | review | repair | done | blocked
assignee:
author:
author_family:
reviewer:
reviewer_family:
depends_on: []
blocked_by: []
files: []
estimate:                 # 0.5d–1.5d; above 2d split it
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# XX-NN — title

## Goal

<!-- one clear result that can be reviewed on its own -->

## Scope

- [ ] <!-- 3–7 sub-points -->

## Definition of done (besides the common one)

## Log (author)

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
`;

const EXCLUDE_BLOCK = ['# CooperationAI: local task board and rules, never versioned', '.coop/'];

/** Resolves the folder to connect: clones a URL, checks for git, inits when asked. */
function prepareRoot(options: ConnectOptions, report: Pick<ConnectReport, 'created'>): string {
  const target = options.target ?? '.';
  if (URL_LIKE.test(target)) {
    const name = basename(target.replace(/[\\/]+$/, '')).replace(/\.git$/, '') || 'project';
    if (!options.into) {
      throw new CliError(
        EXIT.usage,
        `To clone ${target}, say where: coop connect ${target} --into ${join(options.cwd, name)}`,
      );
    }
    const into = resolve(options.cwd, options.into);
    if (existsSync(into)) {
      if (!statSync(into).isDirectory()) {
        throw new CliError(
          EXIT.refused,
          `${into} is a file, not a folder: choose an empty or new folder for the clone.`,
        );
      }
      if (readdirSync(into).length > 0) {
        throw new CliError(
          EXIT.refused,
          `${into} is not empty: choose an empty or new folder for the clone.`,
        );
      }
    }
    try {
      git(options.cwd, 'clone', '--quiet', target, into);
    } catch (error) {
      throw new CliError(
        EXIT.notFound,
        `git clone ${target} failed: ${(error as { stderr?: string }).stderr?.trim() || String(error)}`,
      );
    }
    report.created.push(`${into} (clone of ${target})`);
    return into;
  }

  const folder = resolve(options.cwd, target);
  if (!existsSync(folder) || !statSync(folder).isDirectory()) {
    throw new CliError(EXIT.notFound, `${folder} is not a folder.`);
  }
  let top: string | null;
  try {
    top = resolve(git(folder, 'rev-parse', '--show-toplevel'));
  } catch {
    top = null;
  }
  if (top === null) {
    if (!options.initGit) {
      throw new CliError(
        EXIT.refused,
        `${folder} is not a git repository. Run "coop connect --init-git" to create one there, or connect another folder.`,
      );
    }
    git(folder, 'init', '--quiet');
    report.created.push(`${join(folder, '.git')} (git init)`);
    return folder;
  }
  const common = resolve(top, git(top, 'rev-parse', '--git-common-dir'));
  const own = resolve(top, git(top, 'rev-parse', '--git-dir'));
  if (common !== own) {
    throw new CliError(
      EXIT.refused,
      `${top} is a worktree of ${resolve(common, '..')}: connect the main checkout instead (tasks work in worktrees of it).`,
    );
  }
  return top;
}

/**
 * Connects a folder or a git URL to CooperationAI (main plan §9.1 steps 1–4): git, the `.coop/`
 * scaffold, the local git exclude, the machine registry, the detected stack and agent tools.
 * Safe to run again: it only adds what is missing and refreshes the detected stack; the owner's
 * files and text are never changed.
 */
export async function connectProject(options: ConnectOptions): Promise<ConnectReport> {
  const report: ConnectReport = {
    root: '',
    name: '',
    created: [],
    changed: [],
    skipped: [],
    skills: { created: [], changed: [], skipped: [] },
    stack: [],
    agents: [],
    registry: { id: '', added: false },
  };
  const root = prepareRoot(options, report);
  const name = basename(root);
  report.root = root;
  report.name = name;
  report.stack = detectStack(root);
  const home = options.env['HOME'] ?? options.env['USERPROFILE'];
  const detectedAdapters = detectAdapters({
    env: options.env,
    ...(home ? { home } : {}),
  });
  report.agents = detectedAdapters.map((d) => d.adapter.label);
  const rel = (path: string) => relative(root, path).replaceAll('\\', '/') || '.';

  const coop = join(root, '.coop');
  const ensureDir = async (dir: string) => {
    if (existsSync(dir)) return;
    await mkdir(dir, { recursive: true });
    report.created.push(`${rel(dir)}/`);
  };
  const writeNew = async (file: string, text: string) => {
    if (existsSync(file)) {
      report.skipped.push({ path: rel(file), reason: 'exists — kept as it is' });
      return;
    }
    await writeFileAtomic(file, text);
    report.created.push(rel(file));
  };

  await ensureDir(coop);

  // config.json: new projects get a prefix and the paths; the detected stack is kept up to date.
  const configFile = join(coop, 'config.json');
  if (!existsSync(configFile)) {
    const prefix = options.prefix ?? prefixFor(name);
    if (!/^[A-Z][A-Z0-9]*$/.test(prefix))
      throw new CliError(
        EXIT.usage,
        `--prefix must be capital letters such as CA, not "${prefix}".`,
      );
    const config = {
      prefix,
      tasksDir: '.coop/tasks',
      planFile: '.coop/plan.md',
      stack: report.stack,
    };
    await writeFileAtomic(configFile, `${JSON.stringify(config, null, 2)}\n`);
    report.created.push(rel(configFile));
  } else {
    let config: Record<string, unknown>;
    try {
      config = JSON.parse(readFileSync(configFile, 'utf8')) as Record<string, unknown>;
    } catch {
      throw new CliError(
        EXIT.notFound,
        `${configFile} is not valid JSON: fix it, then connect again.`,
      );
    }
    if (options.prefix && options.prefix !== config['prefix']) {
      report.skipped.push({
        path: rel(configFile),
        reason: `prefix stays ${String(config['prefix'])} (tasks already use it)`,
      });
    }
    if (JSON.stringify(config['stack'] ?? null) !== JSON.stringify(report.stack)) {
      config['stack'] = report.stack;
      await writeFileAtomic(configFile, `${JSON.stringify(config, null, 2)}\n`);
      report.changed.push(`${rel(configFile)} (stack)`);
    } else {
      report.skipped.push({ path: rel(configFile), reason: 'up to date' });
    }
  }

  const description = readmeDescription(root);
  await writeNew(
    join(coop, 'plan.md'),
    `# ${name}\n\n${description ?? '<!-- What the project is, in a few sentences. -->'}\n\n## Goal\n\n<!-- What "done" means for this plan. -->\n\n## Open questions (owner)\n\n<!-- Agents add questions here; answer with an indented "Answer: …" line under a question. -->\n`,
  );
  await ensureDir(join(coop, 'tasks'));
  await writeNew(join(coop, 'tasks', '_template.md'), TEMPLATE);

  // .git/info/exclude: local and shared by every worktree; .gitignore (versioned) is never touched.
  const exclude = resolve(root, git(root, 'rev-parse', '--git-path', 'info/exclude'));
  const current = existsSync(exclude) ? readFileSync(exclude, 'utf8') : '';
  if (current.split(/\r?\n/).some((l) => l.trim() === '.coop/' || l.trim() === '/.coop/')) {
    report.skipped.push({ path: '.git/info/exclude', reason: '.coop/ is already excluded' });
  } else {
    await mkdir(resolve(exclude, '..'), { recursive: true });
    const eol = current.includes('\r\n') ? '\r\n' : '\n';
    const before = current === '' || current.endsWith('\n') ? current : current + eol;
    await writeFileAtomic(
      exclude,
      `${before}${before.trim() ? eol : ''}${EXCLUDE_BLOCK.join(eol)}${eol}`,
    );
    report.changed.push('.git/info/exclude (.coop/)');
  }

  // The rules and the files agent tools read at start (main plan §9.3).
  const savedConfig = JSON.parse(readFileSync(configFile, 'utf8')) as Record<string, unknown>;
  const ownAgentsFile = join(root, 'AGENTS.md');
  const ownRules =
    existsSync(ownAgentsFile) &&
    readFileSync(ownAgentsFile, 'utf8')
      .replace(/<!-- coop:start -->[\s\S]*?<!-- coop:end -->/, '')
      .trim() !== '# AGENTS.md';
  const merge = (part: {
    created: string[];
    changed: string[];
    skipped: { path: string; reason: string }[];
  }) => {
    report.created.push(...part.created);
    report.changed.push(...part.changed);
    report.skipped.push(...part.skipped);
  };
  const text = (key: string, fallback: string) =>
    typeof savedConfig[key] === 'string' ? (savedConfig[key] as string) : fallback;
  merge(
    await writeRulesFile(root, {
      name,
      prefix: text('prefix', prefixFor(name)),
      tasksDir: text('tasksDir', '.coop/tasks'),
      planFile: text('planFile', '.coop/plan.md'),
      projectRules: ownRules ? 'AGENTS.md' : null,
    }),
  );
  const rootFiles = await writeRootFiles(root, {
    rulesPath: '.coop/AGENTS.md',
    touchExisting: true,
  });
  merge(rootFiles);
  // Stubs CooperationAI created are local, like .coop/: never versioned.
  const excludedStubs = await ensureGitExcludes(
    root,
    rootFiles.stubs.map((f) => `/${f}`),
  );
  if (excludedStubs.length) report.changed.push(`.git/info/exclude (${excludedStubs.join(', ')})`);

  // Agent configs (MCP entries, Antigravity rules copy, optional Claude Code SessionStart hook)
  // and CooperationAI's own skills (main plan §9.1 step 6, §10.1).
  if (detectedAdapters.length > 0) {
    const isTracked = (relPath: string) => isGitTracked(root, relPath);
    const adapters = detectedAdapters.map((d) => d.adapter);
    const agentConfigs = await writeAgentConfigs(root, adapters, {
      sessionHook: options.hook === true,
      isTracked,
    });
    merge(agentConfigs);
    const excludedConfigs = await ensureGitExcludes(
      root,
      agentConfigs.excludes.map((f) => `/${f}`),
    );
    if (excludedConfigs.length) {
      report.changed.push(`.git/info/exclude (${excludedConfigs.join(', ')})`);
    }

    const skillsReport = await installOwnSkills(
      root,
      adapters,
      options.skillsSourceDir ? { sourceDir: options.skillsSourceDir } : {},
    );
    report.skills = {
      created: skillsReport.created,
      changed: skillsReport.changed,
      skipped: skillsReport.skipped,
    };
    const excludedSkills = await ensureGitExcludes(root, skillsReport.excludes);
    if (excludedSkills.length) {
      report.changed.push(`.git/info/exclude (${excludedSkills.join(', ')})`);
    }
  } else {
    report.skipped.push({
      path: 'skills',
      reason: 'no agent tools detected',
    });
  }

  // Machine registry (outside the project).
  const registryOptions: RegistryOptions = { env: options.env };
  const samePath = (a: string, b: string) =>
    process.platform === 'win32'
      ? resolve(a).toLowerCase() === resolve(b).toLowerCase()
      : resolve(a) === resolve(b);
  const known = (await readRegistry(registryOptions)).projects.some((p) => samePath(p.path, root));
  const entry = await registerProject({ path: root, name }, registryOptions);
  report.registry = { id: entry.id, added: !known };
  return report;
}

export function formatReport(report: ConnectReport): string {
  const lines = [`Connected ${report.name} (${report.root}).`, ''];
  const list = (title: string, items: string[]) => {
    if (items.length) lines.push(`${title}:`, ...items.map((i) => `  ${i}`), '');
  };
  list('Created', report.created);
  list('Changed', report.changed);
  list(
    'Kept as it is',
    report.skipped.map((s) => `${s.path} — ${s.reason}`),
  );
  const formattedSkills = formatSkillsReport({ ...report.skills, excludes: [] });
  if (formattedSkills) {
    lines.push('Skills:', ...formattedSkills.split('\n').map((l) => `  ${l}`), '');
  } else {
    lines.push('Skills: none installed (no agent tools detected)', '');
  }
  lines.push(`Stack: ${report.stack.join(', ') || 'nothing detected'}`);
  lines.push(`Agent tools on this computer: ${report.agents.join(', ') || 'none found on PATH'}`);
  lines.push(
    `Registry: ${report.registry.added ? 'added as' : 'already there as'} "${report.registry.id}"`,
    '',
  );
  lines.push(
    'Next: "coop board" for the tasks, "coop serve --open" for the page, or ask an agent to draft the plan.',
    '',
  );
  return lines.join('\n');
}
