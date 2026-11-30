import { existsSync, readFileSync } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { detectStack } from '../detect/detect.js';
import { appendEvent, eventsLogPath } from '../events/event-log.js';
import type { Project } from '../project/project.js';
import { withFileLock, writeFileAtomic } from '../tasks/files.js';
import { lineDiff } from './diff.js';
import { hashSkill, hashSkillDir, readSkillFiles } from './files.js';
import { readSkillsLock, writeSkillsLock, type SkillsLock } from './lock.js';
import {
  fetchRepoSkills,
  searchDirectory,
  SKILL_NAME_RE,
  SOURCE_RE,
  type RepoSkill,
  type SkillSourceOptions,
} from './sources.js';

/** Proposals waiting for the owner (skills from sources that are not trusted). */
export const SKILL_PROPOSALS_FILE = '.coop/skills-proposals.json';
/** CooperationAI's own skills keep their names; nothing from outside replaces them. */
const OWN_PREFIX = 'coop-';
const PREVIEW_LINES = 40;

export interface SkillProposal {
  name: string;
  source: string;
  commit: string;
  path: string;
  description: string;
  installs: number;
  /** Why it was found: the stack term or the agent's need. */
  reason: string;
  /** The first lines of its SKILL.md (data written by others, shown as text). */
  preview: string;
  files: string[];
  hasScripts: boolean;
}

export interface SkillSearchReport {
  terms: string[];
  installed: {
    name: string;
    source: string;
    commit: string;
    paths: string[];
    hasScripts: boolean;
  }[];
  proposed: SkillProposal[];
  skipped: { name: string; source: string; reason: string }[];
  errors: string[];
  /** Folders created, for `.git/info/exclude`. */
  excludes: string[];
}

export interface SkillContext extends SkillSourceOptions {
  /** Project skill folders of the detected agent tools (`.claude/skills`, `.agents/skills`, …). */
  folders: readonly string[];
  now?: Date;
}

/** Stack labels of `detectStack` → search terms. */
const STACK_TERMS: Record<string, string> = {
  React: 'react',
  Vue: 'vue',
  Svelte: 'svelte',
  Angular: 'angular',
  'Next.js': 'nextjs',
  Vite: 'vite',
  Express: 'express',
  Fastify: 'fastify',
  Electron: 'electron',
  Vitest: 'vitest',
  Jest: 'jest',
  Playwright: 'playwright',
  'Tailwind CSS': 'tailwind',
  TypeScript: 'typescript',
  '.NET': 'dotnet',
  Python: 'python',
  Go: 'golang',
  Rust: 'rust',
  Docker: 'docker',
  'GitHub Actions': 'github actions',
};

/** Search terms for a project from its stack (main plan §10.2). */
export function stackTerms(root: string): string[] {
  return [...new Set(detectStack(root).flatMap((label) => STACK_TERMS[label] ?? []))];
}

/** A word's stem for matching: "testing" and "tests" both match "test". */
const stem = (word: string) => word.slice(0, Math.max(4, word.length - 3));

/**
 * How well a skill fits the terms. For each term, the share of its words found in the name counts
 * double and in the description once (a stack term is one word; an agent's need may be several).
 */
export function fitScore(
  skill: { name: string; description?: string },
  terms: readonly string[],
): number {
  const name = skill.name.toLowerCase();
  const description = (skill.description ?? '').toLowerCase();
  return terms.reduce((score, term) => {
    const words = term
      .toLowerCase()
      .split(/[^a-z0-9.+#]+/)
      .filter((w) => w.length > 1);
    if (words.length === 0) return score;
    const share = (text: string) =>
      words.filter((w) => text.includes(stem(w))).length / words.length;
    return score + 2 * share(name) + share(description);
  }, 0);
}

/** A skill counts as found for the terms when at least half of a term's words match. */
export const FIT_THRESHOLD = 0.5;

/** Ranking: stack fit first, popularity (installs, log scale) breaks ties. */
export function rankScore(fit: number, installs: number): number {
  return fit * 10 + Math.log10(1 + installs);
}

const trustedSet = (project: Project) =>
  new Set(project.config.trustedSkillSources.map((s) => s.toLowerCase()));

export function isTrustedSource(project: Project, source: string): boolean {
  return trustedSet(project).has(source.toLowerCase());
}

export function readProposals(root: string): SkillProposal[] {
  const file = join(root, SKILL_PROPOSALS_FILE);
  if (!existsSync(file)) return [];
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as { proposals?: SkillProposal[] };
    return Array.isArray(parsed.proposals) ? parsed.proposals : [];
  } catch {
    return [];
  }
}

async function writeProposals(root: string, proposals: readonly SkillProposal[]): Promise<void> {
  const file = join(root, SKILL_PROPOSALS_FILE);
  await mkdir(dirname(file), { recursive: true });
  await withFileLock(file, async () => {
    await writeFileAtomic(file, `${JSON.stringify({ proposals }, null, 2)}\n`);
  });
}

function toProposal(skill: RepoSkill, installs: number, reason: string): SkillProposal {
  return {
    name: skill.name,
    source: skill.source,
    commit: skill.commit,
    path: skill.path,
    description: skill.description,
    installs,
    reason,
    preview: (skill.files.get('SKILL.md') ?? '').split(/\r?\n/).slice(0, PREVIEW_LINES).join('\n'),
    files: [
      ...skill.files.keys(),
      ...(skill.skippedLinks ?? []).map((link) => `${link} (link, not installed)`),
    ],
    hasScripts: skill.hasScripts,
  };
}

/**
 * Copies a fetched skill into every skill folder and records it in the lock, pinned to its
 * commit. Nothing in it is run. `approval` says who allowed it: a skill from a source that is not
 * trusted is installed only on the owner's click — the guard of main plan §10.2.
 */
export async function installFetchedSkill(
  project: Project,
  skill: RepoSkill,
  approval: 'trusted' | 'owner',
  context: SkillContext,
): Promise<{ installed: boolean; paths: string[]; excludes: string[]; reason?: string }> {
  if (approval !== 'owner' && !isTrustedSource(project, skill.source))
    return {
      installed: false,
      paths: [],
      excludes: [],
      reason: 'not a trusted source: needs the owner',
    };
  if (!SKILL_NAME_RE.test(skill.name) || skill.name.startsWith(OWN_PREFIX))
    return { installed: false, paths: [], excludes: [], reason: 'name reserved or not valid' };
  const lock = readSkillsLock(project.root);
  const locked = lock.skills[skill.name];
  if (locked && locked.source !== skill.source)
    return {
      installed: false,
      paths: [],
      excludes: [],
      reason: `"${skill.name}" is already installed from ${locked.source}`,
    };
  const paths: string[] = [];
  const excludes: string[] = [];
  for (const folder of [...new Set(context.folders)]) {
    const rel = `${folder}/${skill.name}`;
    const target = join(project.root, rel);
    const current = hashSkillDir(target);
    if (existsSync(target) && !(locked && locked.paths.includes(rel) && current === locked.hash))
      continue; // a folder that is not ours, or changed by hand: kept
    const created = !existsSync(target);
    await rm(target, { recursive: true, force: true });
    for (const [name, text] of skill.files) {
      const path = join(target, name);
      await mkdir(dirname(path), { recursive: true });
      await writeFileAtomic(path, text);
    }
    paths.push(rel);
    if (created) excludes.push(`/${rel}/`);
  }
  if (paths.length === 0)
    return {
      installed: false,
      paths,
      excludes,
      reason: 'every target folder holds a skill of that name that is not ours',
    };
  lock.skills[skill.name] = {
    source: skill.source,
    commit: skill.commit,
    path: skill.path,
    hash: hashSkill(skill.files),
    paths: paths.sort(),
    hasScripts: skill.hasScripts,
  };
  await writeSkillsLock(project.root, lock);
  await appendEvent(eventsLogPath(project.root), {
    at: (context.now ?? new Date()).toISOString(),
    type: 'note',
    actor: approval === 'owner' ? 'owner' : 'cooperationai',
    note: `skill ${skill.name} installed from ${skill.source}@${skill.commit.slice(0, 7)}${approval === 'trusted' ? ' (trusted source)' : ''}`,
  });
  return { installed: true, paths, excludes };
}

/**
 * Looks for skills (main plan §10.2–10.3): the terms are the project's stack, or an agent's need.
 * It asks the skills directory and the trusted repositories, ranks by fit and popularity, installs
 * the best matches from trusted sources (pinned), and keeps the others as proposals for the owner.
 */
export async function searchSkills(
  project: Project,
  context: SkillContext & { need?: string; limit?: number },
): Promise<SkillSearchReport> {
  const terms = context.need?.trim()
    ? [context.need.trim().toLowerCase()]
    : stackTerms(project.root);
  const report: SkillSearchReport = {
    terms,
    installed: [],
    proposed: [],
    skipped: [],
    errors: [],
    excludes: [],
  };
  if (terms.length === 0) return report;
  const limit = context.limit ?? 5;
  const lock = readSkillsLock(project.root);

  // Candidates: directory hits for every term, and every skill of the trusted repositories.
  const candidates = new Map<
    string,
    { name: string; source: string; installs: number; reason: string }
  >();
  for (const term of terms) {
    const found = await searchDirectory(term, context);
    if (!found.ok) {
      report.errors.push(found.reason);
      continue;
    }
    for (const hit of found.hits)
      candidates.set(`${hit.source}/${hit.name}`, { ...hit, reason: term });
  }
  const repos = new Map<string, RepoSkill[]>();
  const repoSkills = (source: string): RepoSkill[] => {
    const cached = repos.get(source);
    if (cached) return cached;
    const fetched = fetchRepoSkills(source, context);
    if (!fetched.ok) report.errors.push(fetched.reason);
    const list = fetched.ok ? fetched.skills : [];
    repos.set(source, list);
    return list;
  };
  for (const source of project.config.trustedSkillSources) {
    for (const skill of repoSkills(source)) {
      const key = `${skill.source}/${skill.name}`;
      if (!candidates.has(key) && fitScore(skill, terms) >= FIT_THRESHOLD)
        candidates.set(key, {
          name: skill.name,
          source: skill.source,
          installs: 0,
          reason: terms.join(', '),
        });
    }
  }

  // Fetch, score, rank.
  const scored: { skill: RepoSkill; installs: number; reason: string; score: number }[] = [];
  for (const c of candidates.values()) {
    if (lock.skills[c.name] || c.name.startsWith(OWN_PREFIX)) continue;
    const skill = repoSkills(c.source).find((s) => s.name === c.name);
    if (!skill) {
      report.skipped.push({
        name: c.name,
        source: c.source,
        reason: 'not found in its repository',
      });
      continue;
    }
    const fit = fitScore(skill, terms) || 1; // the directory matched it on the term
    scored.push({
      skill,
      installs: c.installs,
      reason: c.reason,
      score: rankScore(fit, c.installs),
    });
  }
  scored.sort((a, b) => b.score - a.score || a.skill.name.localeCompare(b.skill.name));

  const proposals = readProposals(project.root).filter((p) => !lock.skills[p.name]);
  for (const { skill, installs, reason } of scored.slice(0, limit)) {
    if (isTrustedSource(project, skill.source)) {
      const done = await installFetchedSkill(project, skill, 'trusted', context);
      if (done.installed) {
        report.installed.push({
          name: skill.name,
          source: skill.source,
          commit: skill.commit,
          paths: done.paths,
          hasScripts: skill.hasScripts,
        });
        report.excludes.push(...done.excludes);
      } else
        report.skipped.push({
          name: skill.name,
          source: skill.source,
          reason: done.reason ?? 'not installed',
        });
    } else {
      const proposal = toProposal(skill, installs, reason);
      report.proposed.push(proposal);
      const at = proposals.findIndex(
        (p) => p.name === proposal.name && p.source === proposal.source,
      );
      if (at >= 0) proposals[at] = proposal;
      else proposals.push(proposal);
    }
  }
  await writeProposals(project.root, proposals);
  return report;
}

/** The owner's click on a proposal: fetches the exact previewed commit and installs it. */
export async function installProposal(
  project: Project,
  source: string,
  name: string,
  context: SkillContext,
): Promise<{
  installed: boolean;
  paths: string[];
  excludes: string[];
  reason?: string;
  commit?: string;
}> {
  if (!SOURCE_RE.test(source) || !SKILL_NAME_RE.test(name))
    return { installed: false, paths: [], excludes: [], reason: 'not a valid source or name' };
  const proposal = readProposals(project.root).find((p) => p.name === name && p.source === source);
  if (!proposal) {
    return {
      installed: false,
      paths: [],
      excludes: [],
      reason: `no saved proposal for ${name} from ${source}`,
    };
  }
  const fetched = fetchRepoSkills(source, {
    ...context,
    commit: proposal.commit,
  });
  if (!fetched.ok) return { installed: false, paths: [], excludes: [], reason: fetched.reason };
  const skill = fetched.skills.find((s) => s.name === name);
  if (!skill)
    return { installed: false, paths: [], excludes: [], reason: `${name} not found in ${source}` };
  const done = await installFetchedSkill(project, skill, 'owner', context);
  if (done.installed)
    await writeProposals(
      project.root,
      readProposals(project.root).filter((p) => !(p.name === name && p.source === source)),
    );
  return { ...done, commit: skill.commit };
}

/** The owner's "not now" on a proposal. */
export async function dismissProposal(
  project: Project,
  source: string,
  name: string,
): Promise<boolean> {
  const before = readProposals(project.root);
  const after = before.filter((p) => !(p.name === name && p.source === source));
  if (after.length === before.length) return false;
  await writeProposals(project.root, after);
  return true;
}

export interface SkillUpdateCheck {
  name: string;
  source: string;
  from: string;
  to: string;
  upToDate: boolean;
  diff: string[];
}

/** What an update of an installed skill would change (the diff is shown before anything changes). */
export function checkSkillUpdate(
  project: Project,
  name: string,
  context: SkillSourceOptions,
): { ok: true; check: SkillUpdateCheck; skill: RepoSkill } | { ok: false; reason: string } {
  const locked = readSkillsLock(project.root).skills[name];
  if (!locked || !locked.commit || locked.source === 'cooperationai')
    return { ok: false, reason: `${name} is not a skill installed from another source` };
  const fetched = fetchRepoSkills(locked.source, context);
  if (!fetched.ok) return { ok: false, reason: fetched.reason };
  const skill = fetched.skills.find((s) => s.name === name);
  if (!skill) return { ok: false, reason: `${name} is no longer in ${locked.source}` };
  const installedPath = locked.paths[0];
  const before = installedPath
    ? readSkillFiles(join(project.root, installedPath))
    : new Map<string, string>();
  const names = [...new Set([...before.keys(), ...skill.files.keys()])].sort();
  const diff = names.flatMap((file) => {
    const a = before.get(file);
    const b = skill.files.get(file);
    if (a === b) return [];
    if (a === undefined) return [`${file} (new file)`];
    if (b === undefined) return [`${file} (removed)`];
    return [`${file}:`, ...lineDiff(a, b).map((l) => `  ${l}`)];
  });
  return {
    ok: true,
    skill,
    check: {
      name,
      source: locked.source,
      from: locked.commit,
      to: skill.commit,
      upToDate: hashSkill(skill.files) === locked.hash,
      diff,
    },
  };
}

/** Applies an update the owner has seen, pinning the new commit. */
export async function updateSkill(
  project: Project,
  name: string,
  context: SkillContext,
): Promise<{ updated: boolean; reason?: string; commit?: string }> {
  const checked = checkSkillUpdate(project, name, context);
  if (!checked.ok) return { updated: false, reason: checked.reason };
  if (checked.check.upToDate)
    return { updated: false, reason: 'up to date', commit: checked.check.from };
  const done = await installFetchedSkill(project, checked.skill, 'owner', context);
  return done.installed
    ? { updated: true, commit: checked.skill.commit }
    : { updated: false, ...(done.reason ? { reason: done.reason } : {}) };
}

/** Removes a skill installed from another source: its folders listed in the lock, and the lock entry. */
export async function removeSkill(
  project: Project,
  name: string,
  now: Date = new Date(),
): Promise<{ removed: string[] }> {
  const lock: SkillsLock = readSkillsLock(project.root);
  const locked = lock.skills[name];
  if (!locked || locked.source === 'cooperationai') return { removed: [] };
  for (const rel of locked.paths)
    await rm(join(project.root, rel), { recursive: true, force: true });
  Reflect.deleteProperty(lock.skills, name);
  await writeSkillsLock(project.root, lock);
  await appendEvent(eventsLogPath(project.root), {
    at: now.toISOString(),
    type: 'note',
    actor: 'owner',
    note: `skill ${name} removed`,
  });
  return { removed: locked.paths };
}
