import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { z } from 'zod';
import { readSkillFiles, skillFrontMatter } from './files.js';

/** `owner/repo` of a skill source; nothing else ever reaches git. */
export const SOURCE_RE = /^[A-Za-z0-9][\w.-]{0,99}\/[A-Za-z0-9][\w.-]{0,99}$/;
/** A skill (folder) name. */
export const SKILL_NAME_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/i;
const COMMIT_SHA_RE = /^[0-9a-f]{40}$/i;

export interface SkillSourceOptions {
  /** Base URL of the skills directory (default `https://skills.sh`, or `SKILLS_API_URL`). */
  directoryUrl?: string;
  /**
   * The git URL of a source (default `<COOP_SKILLS_GIT_BASE or https://github.com>/<owner>/<repo>.git`);
   * tests map it to local repositories.
   */
  repoUrl?: (source: string) => string;
  /** `fetch` for the directory (tests pass a local one). */
  fetch?: typeof fetch;
  env?: NodeJS.ProcessEnv;
}

/** One hit of the skills directory (skills.sh, the API behind `npx skills find`). */
export interface DirectoryHit {
  name: string;
  source: string;
  installs: number;
}

const searchResponse = z.object({
  skills: z.array(
    z.object({
      name: z.string(),
      source: z.string(),
      installs: z.number().optional(),
    }),
  ),
});

/**
 * Searches the skills directory the way `npx skills find` does (`GET <base>/api/search?q=`),
 * without running the `skills` package. Hits whose source or name is not well formed are dropped.
 */
export async function searchDirectory(
  query: string,
  options: SkillSourceOptions = {},
): Promise<{ ok: true; hits: DirectoryHit[] } | { ok: false; reason: string }> {
  const base = (
    options.directoryUrl ??
    (options.env ?? process.env)['SKILLS_API_URL'] ??
    'https://skills.sh'
  ).replace(/\/+$/, '');
  const doFetch = options.fetch ?? fetch;
  try {
    const response = await doFetch(`${base}/api/search?q=${encodeURIComponent(query)}`, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return { ok: false, reason: `skills directory: HTTP ${response.status}` };
    const parsed = searchResponse.safeParse(await response.json());
    if (!parsed.success) return { ok: false, reason: 'skills directory: unexpected answer' };
    return {
      ok: true,
      hits: parsed.data.skills
        .filter((s) => SOURCE_RE.test(s.source) && SKILL_NAME_RE.test(s.name))
        .map((s) => ({ name: s.name, source: s.source, installs: s.installs ?? 0 })),
    };
  } catch (error) {
    return {
      ok: false,
      reason: `skills directory: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

/** A skill folder as found in a fetched repository. */
export interface RepoSkill {
  name: string;
  source: string;
  commit: string;
  /** Folder inside the repository, e.g. `skills/react-best-practices`. */
  path: string;
  description: string;
  files: Map<string, string>;
  /** Relative paths of symbolic links skipped when reading this skill folder (never installed). */
  skippedLinks?: string[];
  hasScripts: boolean;
}

const SCRIPT_FILE = /\.(sh|bash|zsh|ps1|psm1|bat|cmd|exe|py|js|mjs|cjs|ts|rb|pl|php)$/i;

/** Whether a skill carries files that could be run (a `scripts/` folder or script files). */
export function skillHasScripts(files: ReadonlyMap<string, string>): boolean {
  return [...files.keys()].some((f) => f.startsWith('scripts/') || SCRIPT_FILE.test(f));
}

/** The folders holding a regular `SKILL.md` up to three levels deep, never following symlinks. */
export function skillFolders(root: string): string[] {
  const found: string[] = [];
  const hasRegularSkillMd = (dir: string): boolean => {
    const file = join(dir, 'SKILL.md');
    if (!existsSync(file)) return false;
    try {
      return lstatSync(file).isFile();
    } catch {
      return false;
    }
  };
  const walk = (dir: string, depth: number) => {
    if (dir !== root && hasRegularSkillMd(dir)) {
      found.push(dir);
      return;
    }
    if (depth >= 3) return;
    let names: string[];
    try {
      names = readdirSync(dir);
    } catch {
      return;
    }
    for (const name of names.sort()) {
      if (name === '.git' || name === 'node_modules') continue;
      const path = join(dir, name);
      try {
        if (lstatSync(path).isDirectory()) walk(path, depth + 1);
      } catch {
        // unreadable entry: skip
      }
    }
  };
  walk(root, 0);
  return found;
}

/**
 * Fetches a source repository at its newest commit — or at a specific pinned `commit` when given —
 * with hooks disabled and nothing executed, and lists its skills. Symbolic links are never
 * followed. The clone is removed again; the skills carry their regular files.
 */
export function fetchRepoSkills(
  source: string,
  options: SkillSourceOptions & { commit?: string } = {},
): { ok: true; commit: string; skills: RepoSkill[] } | { ok: false; reason: string } {
  if (!SOURCE_RE.test(source)) return { ok: false, reason: `"${source}" is not owner/repo` };
  const wantedCommit = options.commit?.trim();
  if (wantedCommit !== undefined && !COMMIT_SHA_RE.test(wantedCommit)) {
    return { ok: false, reason: `"${options.commit}" is not a valid commit sha` };
  }
  const gitBase = (
    (options.env ?? process.env)['COOP_SKILLS_GIT_BASE'] ?? 'https://github.com'
  ).replace(/\/+$/, '');
  const url = options.repoUrl ? options.repoUrl(source) : `${gitBase}/${source}.git`;
  const dir = mkdtempSync(join(tmpdir(), 'coop-skill-src-'));
  const git = (cwd: string, ...args: string[]) =>
    execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...(options.env ?? process.env), GIT_TERMINAL_PROMPT: '0' },
      timeout: 120_000,
      windowsHide: true,
    }).trim();
  try {
    const repo = join(dir, 'repo');
    if (wantedCommit) {
      // Try shallow fetch of the exact commit first; fall back to full clone + checkout when the
      // remote (e.g. a local file:// repository) refuses shallow fetch by raw SHA.
      let checkedOut = false;
      try {
        git(dir, 'init', '--quiet', '--template=', 'repo');
        git(repo, 'remote', 'add', 'origin', '--', url);
        git(
          repo,
          '-c',
          'core.hooksPath=/dev/null',
          'fetch',
          '--quiet',
          '--depth',
          '1',
          'origin',
          wantedCommit,
        );
        git(repo, '-c', 'core.hooksPath=/dev/null', 'checkout', '--quiet', 'FETCH_HEAD');
        checkedOut = true;
      } catch {
        rmSync(repo, { recursive: true, force: true });
      }
      if (!checkedOut) {
        git(
          dir,
          '-c',
          'core.hooksPath=/dev/null',
          'clone',
          '--quiet',
          '--template=',
          '--',
          url,
          'repo',
        );
        try {
          git(repo, '-c', 'core.hooksPath=/dev/null', 'checkout', '--quiet', wantedCommit);
        } catch {
          return {
            ok: false,
            reason: `commit ${wantedCommit} is no longer available in ${source}`,
          };
        }
      }
    } else {
      // Hooks never run on clone, and the template folder is empty: nothing from the repository runs.
      git(
        dir,
        '-c',
        'core.hooksPath=/dev/null',
        'clone',
        '--quiet',
        '--depth',
        '1',
        '--template=',
        '--',
        url,
        'repo',
      );
    }
    const commit = git(repo, 'rev-parse', 'HEAD');
    if (wantedCommit && commit.toLowerCase() !== wantedCommit.toLowerCase()) {
      return {
        ok: false,
        reason: `commit ${wantedCommit} is no longer available in ${source}`,
      };
    }
    const skills = skillFolders(repo).map((folder) => {
      const skippedLinks: string[] = [];
      const files = readSkillFiles(folder, skippedLinks);
      const front = skillFrontMatter(files.get('SKILL.md') ?? '') ?? {};
      const name = folder.replaceAll('\\', '/').split('/').pop() ?? '';
      return {
        name,
        source,
        commit,
        path: relative(repo, folder).replaceAll('\\', '/'),
        description: front['description'] ?? '',
        files,
        skippedLinks,
        hasScripts: skillHasScripts(files),
      };
    });
    return { ok: true, commit, skills: skills.filter((s) => SKILL_NAME_RE.test(s.name)) };
  } catch (error) {
    const err = error as { stderr?: string; message?: string };
    return {
      ok: false,
      reason: `${source}: ${(err.stderr ?? err.message ?? String(error)).trim()}`,
    };
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 40 });
  }
}
