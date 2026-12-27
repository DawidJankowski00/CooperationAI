import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import { appendEvent, eventsLogPath } from '../events/event-log.js';
import { loadProjectState, type Project } from '../project/project.js';
import { withFileLock, writeFileAtomic } from '../tasks/files.js';
import { isMerged } from '../tasks/schema.js';
import { runGh, type GhOptions } from './gh.js';

/** Issues CooperationAI could not close yet; shown under "your move", retried on the next run. */
export const ISSUE_SYNC_FILE = '.coop/issues-sync.json';

export interface IssueCloseFailure {
  issue: number;
  taskId: string;
  reason: string;
  at: string;
}

export interface CloseIssuesResult {
  /** Issues commented on and closed by this run. */
  closed: { issue: number; taskId: string; sha: string }[];
  /** Issues already closed (by an earlier run or by hand): nothing done. */
  alreadyClosed: number[];
  failed: IssueCloseFailure[];
  /** Why nothing ran at all (setting off), or null. */
  skipped: string | null;
}

/** The hidden marker in our comment: a second run sees it and never comments twice. */
export const mergedMarker = (taskId: string) => `<!-- coop:merged ${taskId} -->`;

const issueViewSchema = z.object({
  state: z.string(),
  comments: z.array(z.object({ body: z.string().nullable().optional() })).optional(),
});

function git(root: string, ...args: string[]): string | null {
  try {
    return execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
    }).trim();
  } catch {
    return null;
  }
}

/** `https://github.com/<owner>/<repo>` from the `origin` remote, or null when it is not GitHub. */
export function githubRepoUrl(remote: string | null): string | null {
  if (!remote) return null;
  const match =
    /^(?:https?:\/\/(?:[^@/]+@)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(
      remote.trim(),
    );
  return match ? `https://github.com/${match[1]}/${match[2]}` : null;
}

/** The comment on the issue: the task, the merge sha with a link to it, and the marker. */
export function mergedComment(taskId: string, sha: string, repoUrl: string | null): string {
  const commit = repoUrl ? `[\`${sha.slice(0, 7)}\`](${repoUrl}/commit/${sha})` : `\`${sha}\``;
  return `Done in CooperationAI task ${taskId}, merged in ${commit}.\n\n${mergedMarker(taskId)}\n`;
}

interface SyncState {
  /** Issues known to be closed: never asked about again. */
  closed: number[];
  failures: IssueCloseFailure[];
}

function readSyncState(root: string): SyncState {
  const file = join(root, ISSUE_SYNC_FILE);
  if (!existsSync(file)) return { closed: [], failures: [] };
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as Partial<SyncState>;
    return {
      closed: Array.isArray(parsed.closed) ? parsed.closed.filter((n) => Number.isInteger(n)) : [],
      failures: Array.isArray(parsed.failures) ? parsed.failures : [],
    };
  } catch {
    return { closed: [], failures: [] };
  }
}

/** Issues of merged tasks that could not be closed yet (for "your move"). */
export function readIssueCloseFailures(root: string): IssueCloseFailure[] {
  return readSyncState(root).failures;
}

/**
 * After a task is merged (main plan §11): comments on its GitHub issue with the merge sha and a
 * link, then closes it. Idempotent — a closed issue is left alone, and a comment carrying our
 * marker is never posted twice (a run that commented but could not close only closes next time).
 * Failures are kept in `.coop/issues-sync.json` and retried on the next run.
 */
export async function closeMergedIssues(
  project: Project,
  options: GhOptions & { now?: Date } = {},
): Promise<CloseIssuesResult> {
  const result: CloseIssuesResult = { closed: [], alreadyClosed: [], failed: [], skipped: null };
  if (!project.config.issues.closeOnMerge) {
    result.skipped = 'closing issues after merge is turned off (issues.closeOnMerge)';
    return result;
  }
  const now = options.now ?? new Date();
  const gh: GhOptions = {
    ...(options.env ? { env: options.env } : {}),
    ...(options.ghCommand ? { ghCommand: options.ghCommand } : {}),
  };
  const state = loadProjectState(project);
  const known = new Set(readSyncState(project.root).closed);
  const merged = state.tasks
    .map((t) => t.task)
    .filter((t) => t.issue !== null && isMerged(t) && !known.has(t.issue))
    .sort((a, b) => (a.issue ?? 0) - (b.issue ?? 0));
  if (merged.length === 0) {
    await saveSyncState(project.root, [], []);
    return result;
  }
  const repoUrl = githubRepoUrl(git(project.root, 'remote', 'get-url', 'origin'));

  for (const task of merged) {
    const issue = task.issue as number;
    const fail = (reason: string) =>
      result.failed.push({ issue, taskId: task.id, reason, at: now.toISOString() });

    const view = await runGh(
      project.root,
      ['issue', 'view', String(issue), '--json', 'state,comments'],
      gh,
    );
    if (!view.ok) {
      fail(view.reason);
      continue;
    }
    let parsed: z.infer<typeof issueViewSchema>;
    try {
      parsed = issueViewSchema.parse(JSON.parse(view.stdout));
    } catch {
      fail('unexpected output of gh issue view');
      continue;
    }
    if (parsed.state.toUpperCase() !== 'OPEN') {
      result.alreadyClosed.push(issue);
      continue;
    }

    // `merged:` is free text in the file: only a commit sha goes to git and into the comment.
    const short = (task.merged as string).trim();
    if (!/^[0-9a-f]{7,40}$/i.test(short)) {
      fail(`merged: "${short}" is not a commit sha`);
      continue;
    }
    const sha = git(project.root, 'rev-parse', '--verify', `${short}^{commit}`) ?? short;
    const commented = (parsed.comments ?? []).some((c) => c.body?.includes(mergedMarker(task.id)));
    if (!commented) {
      // The comment goes through a file: no text of ours ever passes through cmd.exe.
      const dir = mkdtempSync(join(tmpdir(), 'coop-comment-'));
      const file = join(dir, 'comment.md');
      writeFileSync(file, mergedComment(task.id, sha, repoUrl), 'utf8');
      try {
        const comment = await runGh(
          project.root,
          ['issue', 'comment', String(issue), '--body-file', file],
          gh,
        );
        if (!comment.ok) {
          fail(comment.reason);
          continue;
        }
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
    const close = await runGh(project.root, ['issue', 'close', String(issue)], gh);
    if (!close.ok) {
      fail(close.reason);
      continue;
    }
    result.closed.push({ issue, taskId: task.id, sha });
    await appendEvent(eventsLogPath(project.root), {
      at: now.toISOString(),
      type: 'note',
      actor: 'owner',
      task_id: task.id,
      note: `issue #${issue} commented (${sha.slice(0, 7)}) and closed`,
    });
  }
  await saveSyncState(
    project.root,
    [...result.closed.map((c) => c.issue), ...result.alreadyClosed],
    result.failed,
  );
  return result;
}

async function saveSyncState(
  root: string,
  newlyClosed: readonly number[],
  failures: readonly IssueCloseFailure[],
): Promise<void> {
  const file = join(root, ISSUE_SYNC_FILE);
  if (newlyClosed.length === 0 && failures.length === 0 && !existsSync(file)) return;
  await mkdir(dirname(file), { recursive: true });
  await withFileLock(file, async () => {
    const before = readSyncState(root);
    const closed = [...new Set([...before.closed, ...newlyClosed])].sort((a, b) => a - b);
    await writeFileAtomic(file, `${JSON.stringify({ closed, failures }, null, 2)}\n`);
  });
}
