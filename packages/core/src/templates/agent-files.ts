import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { writeFileAtomic } from '../tasks/files.js';
import {
  managedBlock,
  renderRulesFile,
  ROOT_FILES,
  RULES_FILE,
  rulesFileVersion,
  RULES_VERSION,
  stubFile,
  upsertManagedBlock,
  type RulesContext,
} from './rules.js';

export interface FileReport {
  created: string[];
  changed: string[];
  skipped: { path: string; reason: string }[];
}

const empty = (): FileReport => ({ created: [], changed: [], skipped: [] });

/**
 * Writes `.coop/AGENTS.md` in the main checkout: created when missing, rewritten when it was made
 * by an older CooperationAI, left alone when it is not ours (no version line).
 */
export async function writeRulesFile(root: string, ctx: RulesContext): Promise<FileReport> {
  const report = empty();
  const file = join(root, RULES_FILE);
  const text = renderRulesFile(ctx);
  if (!existsSync(file)) {
    await mkdir(join(root, '.coop'), { recursive: true });
    await writeFileAtomic(file, text);
    report.created.push(RULES_FILE);
    return report;
  }
  const current = readFileSync(file, 'utf8');
  if (rulesFileVersion(current) === null) {
    report.skipped.push({
      path: RULES_FILE,
      reason: 'not written by CooperationAI — kept as it is',
    });
  } else if (current === text) {
    report.skipped.push({
      path: RULES_FILE,
      reason: `up to date (rules version ${RULES_VERSION})`,
    });
  } else {
    await writeFileAtomic(file, text);
    report.changed.push(`${RULES_FILE} (rules version ${RULES_VERSION})`);
  }
  return report;
}

export interface RootFilesOptions {
  /** How the files point to the rules: `.coop/AGENTS.md`, or an absolute path in a worktree. */
  rulesPath: string;
  /**
   * Main checkout: the owner's existing files get the managed block (appended or updated).
   * Worktree: existing (tracked) files are left alone, so `git status` stays clean.
   */
  touchExisting: boolean;
}

/**
 * Makes every root file agent tools read at start (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`) point
 * to the rules. Missing files become short stubs, which are excluded from git locally; the
 * owner's files get only the managed block — their own text stays byte for byte.
 */
export async function writeRootFiles(
  dir: string,
  options: RootFilesOptions,
): Promise<FileReport & { stubs: string[] }> {
  const report = { ...empty(), stubs: [] as string[] };
  for (const name of ROOT_FILES) {
    const file = join(dir, name);
    if (!existsSync(file)) {
      await writeFileAtomic(file, stubFile(name, options.rulesPath));
      report.created.push(`${name} (points to the rules)`);
      report.stubs.push(name);
      continue;
    }
    if (!options.touchExisting) {
      report.skipped.push({
        path: name,
        reason: 'versioned file of the project — not changed in a worktree',
      });
      continue;
    }
    const { text, changed } = upsertManagedBlock(
      readFileSync(file, 'utf8'),
      managedBlock(name, options.rulesPath),
    );
    if (changed) {
      await writeFileAtomic(file, text);
      report.changed.push(`${name} (managed block — your text is unchanged)`);
    } else {
      report.skipped.push({ path: name, reason: 'already points to the rules' });
    }
  }
  return report;
}

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  }).trim();

const EXCLUDE_HEADER = '# CooperationAI: local files, never versioned';

/**
 * Adds patterns to `.git/info/exclude` (local, shared by every worktree of the repository; the
 * versioned `.gitignore` is never touched). Returns the patterns that were added.
 */
export async function ensureGitExcludes(
  repoDir: string,
  patterns: readonly string[],
): Promise<string[]> {
  const exclude = resolve(repoDir, git(repoDir, 'rev-parse', '--git-path', 'info/exclude'));
  const current = existsSync(exclude) ? readFileSync(exclude, 'utf8') : '';
  const lines = new Set(current.split(/\r?\n/).map((l) => l.trim()));
  const missing = patterns.filter((p) => !lines.has(p));
  if (missing.length === 0) return [];
  const eol = current.includes('\r\n') ? '\r\n' : '\n';
  const base = current === '' || current.endsWith('\n') ? current : current + eol;
  const header = lines.has(EXCLUDE_HEADER) ? [] : [EXCLUDE_HEADER];
  await mkdir(resolve(exclude, '..'), { recursive: true });
  await writeFileAtomic(
    exclude,
    `${base}${base.trim() && header.length ? eol : ''}${[...header, ...missing].join(eol)}${eol}`,
  );
  return missing;
}

/** Whether git tracks a path in a repository (a file the owner versions). */
export function isTracked(repoDir: string, path: string): boolean {
  try {
    git(repoDir, 'ls-files', '--error-unmatch', '--', path);
    return true;
  } catch {
    return false;
  }
}
