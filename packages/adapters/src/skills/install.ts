import { existsSync, readFileSync } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { writeFileAtomic } from '@cooperationai/core';
import type { AgentAdapter } from '../types.js';
import { lineDiff } from './diff.js';
import {
  hashSkill,
  hashSkillDir,
  ownSkillsDir,
  PROJECT_SKILLS,
  readSkillFiles,
} from './skill-files.js';

export const SKILLS_LOCK_FILE = '.coop/skills.lock.json';

/** One installed skill in `.coop/skills.lock.json`. Third-party skills (CA-17) add `commit`. */
export interface LockedSkill {
  source: string;
  hash: string;
  /** Folders it was copied into, relative to the project root. */
  paths: string[];
}

export interface SkillsLock {
  version: 1;
  skills: Record<string, LockedSkill>;
}

export interface SkillsReport {
  created: string[];
  /** Updated copies, each with the diff of what changed. */
  changed: { path: string; diff: string[] }[];
  skipped: { path: string; reason: string }[];
  /** Folders this run created — local files the caller adds to `.git/info/exclude`. */
  excludes: string[];
}

export interface InstallSkillsOptions {
  /** The folder holding the skill sources (default: CooperationAI's `skills/`). */
  sourceDir?: string;
  /** Which skills to install (default: `PROJECT_SKILLS`). */
  names?: readonly string[];
  /** Write `.coop/skills.lock.json` inside `root` (default: `true`; set `false` for worktrees). */
  writeLock?: boolean;
}

export function readSkillsLock(root: string): SkillsLock {
  const file = join(root, SKILLS_LOCK_FILE);
  if (!existsSync(file)) return { version: 1, skills: {} };
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as Partial<SkillsLock>;
    return { version: 1, skills: { ...(parsed.skills ?? {}) } };
  } catch {
    return { version: 1, skills: {} };
  }
}

async function copySkill(files: ReadonlyMap<string, string>, target: string): Promise<void> {
  await rm(target, { recursive: true, force: true });
  for (const [name, text] of files) {
    const path = join(target, name);
    await mkdir(dirname(path), { recursive: true });
    await writeFileAtomic(path, text);
  }
}

/** The diff of every file between two versions of a skill, file by file. */
function skillDiff(
  before: ReadonlyMap<string, string>,
  after: ReadonlyMap<string, string>,
): string[] {
  const names = [...new Set([...before.keys(), ...after.keys()])].sort();
  return names.flatMap((name) => {
    const a = before.get(name);
    const b = after.get(name);
    if (a === b) return [];
    if (a === undefined) return [`${name} (new file)`];
    if (b === undefined) return [`${name} (removed)`];
    return [`${name}:`, ...lineDiff(a, b).map((l) => `  ${l}`)];
  });
}

/**
 * Copies CooperationAI's own skills from one source into every adapter's project skills folder
 * (folders shared by several tools get one copy) and records them in `.coop/skills.lock.json`.
 * Running it again updates copies nobody changed, with a diff in the report; a copy changed by
 * hand, or a folder of the same name that is not ours, is kept as it is.
 */
export async function installOwnSkills(
  root: string,
  adapters: readonly AgentAdapter[],
  options: InstallSkillsOptions = {},
): Promise<SkillsReport> {
  const sourceDir = options.sourceDir ?? ownSkillsDir();
  const names = options.names ?? PROJECT_SKILLS;
  const report: SkillsReport = { created: [], changed: [], skipped: [], excludes: [] };
  const lock = readSkillsLock(root);
  const folders = [...new Set(adapters.map((a) => a.projectSkills))];

  for (const name of names) {
    const source = readSkillFiles(join(sourceDir, name));
    const hash = hashSkill(source);
    const locked = lock.skills[name];
    const paths = new Set<string>();

    for (const folder of folders) {
      const rel = `${folder}/${name}`;
      const target = join(root, rel);
      const current = hashSkillDir(target);
      if (current === null && !existsSync(target)) {
        await copySkill(source, target);
        report.created.push(rel);
        report.excludes.push(`/${rel}/`);
        paths.add(rel);
      } else if (current === hash) {
        report.skipped.push({ path: rel, reason: 'up to date' });
        paths.add(rel);
      } else if (locked && locked.source === 'cooperationai' && current === locked.hash) {
        // Our earlier version, unchanged since: update it and show what changed.
        const diff = skillDiff(readSkillFiles(target), source);
        await copySkill(source, target);
        report.changed.push({ path: rel, diff });
        paths.add(rel);
      } else {
        report.skipped.push({
          path: rel,
          reason:
            locked && locked.paths.includes(rel)
              ? 'changed by hand since it was installed — kept; reinstall by removing the folder'
              : 'a folder of this name that CooperationAI did not install — kept',
        });
      }
    }
    if (paths.size > 0)
      lock.skills[name] = { source: 'cooperationai', hash, paths: [...paths].sort() };
  }

  if (options.writeLock !== false) {
    const text = `${JSON.stringify(lock, null, 2)}\n`;
    const lockFile = join(root, SKILLS_LOCK_FILE);
    if (!existsSync(lockFile) || readFileSync(lockFile, 'utf8') !== text) {
      await mkdir(dirname(lockFile), { recursive: true });
      await writeFileAtomic(lockFile, text);
    }
  }
  return report;
}

/** The report as text lines, diffs indented under each updated skill. */
export function formatSkillsReport(report: SkillsReport): string {
  return [
    ...report.created.map((p) => `+ ${p}`),
    ...report.changed.flatMap((c) => [`~ ${c.path}`, ...c.diff.map((l) => `    ${l}`)]),
    ...report.skipped.map((s) => `= ${s.path} (${s.reason})`),
  ].join('\n');
}
