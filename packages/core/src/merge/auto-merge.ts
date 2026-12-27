import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { promisify } from 'node:util';
import { workModePolicy } from '../config/work-mode.js';
import { appendEvent, eventsLogPath } from '../events/event-log.js';
import { loadProjectState, type Project } from '../project/project.js';
import { isMerged, type Task } from '../tasks/schema.js';
import type { TaskAction } from '../tasks/state-machine.js';
import { mergeTask } from './merge.js';

const execFileAsync = promisify(execFile);

/** Who the event log names for a merge nobody clicked. */
export const AUTO_MERGE_ACTOR = 'auto-merge';

export interface AutoMergeReport {
  merged: { id: string; sha: string }[];
  /** Tasks left to the owner, with the reason; nothing of them was merged. */
  waiting: { id: string; reason: string }[];
}

/** Why the task's worktree is not ready to be merged, or null. Work that is not committed is lost to a merge. */
async function uncommittedWork(task: Task): Promise<string | null> {
  const worktree = task.worktree?.trim();
  if (!worktree || !existsSync(worktree)) return null;
  try {
    const { stdout } = await execFileAsync('git', ['status', '--porcelain'], {
      cwd: worktree,
      encoding: 'utf8',
      maxBuffer: 10 * 1024 * 1024,
      windowsHide: true,
    });
    const files = stdout.split(/\r?\n/).filter(Boolean);
    if (files.length === 0) return null;
    const shown = files.slice(0, 5).map((line) => line.slice(3));
    return `${worktree} has uncommitted changes (${shown.join(', ')}${files.length > 5 ? `, and ${files.length - 5} more` : ''})`;
  } catch (error) {
    return `git status failed in ${worktree}: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`;
  }
}

/**
 * Checked before a task is handed in under Turbo plus (CA-46): the merge follows at once, so
 * everything must be committed. Returns the refusal, or null.
 */
export async function handInProblem(
  project: Project,
  task: Task,
  action: TaskAction,
): Promise<string | null> {
  if (action.type !== 'submit' && action.type !== 'repair_done') return null;
  if (!workModePolicy(project.config.workMode).autoMerge) return null;
  const problem = await uncommittedWork(task);
  return problem === null
    ? null
    : `${task.id} would be merged right away, but ${problem}: commit them on the task's branch first.`;
}

/**
 * Turbo plus (CA-46): merges every task handed in under it, dependencies first. The owner decided
 * this by choosing the mode; it merges only into the branch the main checkout is on and never
 * pushes. A task that cannot be merged (conflict, unclean main checkout, …) stays `done` for the
 * owner, with the reason in its history. Does nothing in every other mode.
 */
export async function autoMergeTasks(
  project: Project,
  options: { now?: Date; env?: NodeJS.ProcessEnv } = {},
): Promise<AutoMergeReport> {
  const report: AutoMergeReport = { merged: [], waiting: [] };
  if (!workModePolicy(project.config.workMode).autoMerge) return report;

  const tried = new Set<string>();
  for (;;) {
    const state = loadProjectState(project);
    const merged = new Set(state.tasks.filter((t) => isMerged(t.task)).map((t) => t.task.id));
    const task = state.tasks
      .map((t) => t.task)
      .find(
        (t) =>
          !tried.has(t.id) &&
          t.status === 'done' &&
          !isMerged(t) &&
          // Only what was handed in under this mode: earlier work still waits for the owner.
          t.work_mode !== null &&
          workModePolicy(t.work_mode).autoMerge &&
          t.depends_on.every((id) => merged.has(id)),
      );
    if (!task) return report;
    tried.add(task.id);
    const uncommitted = await uncommittedWork(task);
    const result = uncommitted
      ? ({ ok: false, message: uncommitted } as const)
      : await mergeTask(project, task.id, { ...options, actor: AUTO_MERGE_ACTOR });
    if (result.ok) {
      report.merged.push({ id: task.id, sha: result.sha });
      continue;
    }
    report.waiting.push({ id: task.id, reason: result.message });
    await appendEvent(eventsLogPath(project.root), {
      at: (options.now ?? new Date()).toISOString(),
      type: 'note',
      actor: AUTO_MERGE_ACTOR,
      task_id: task.id,
      note: `not merged: ${result.message}`,
    });
  }
}

/** One sentence for the agent that handed the task in; empty in the other modes. */
export function autoMergeText(report: AutoMergeReport, id: string): string {
  const merged = report.merged.find((m) => m.id === id);
  if (merged)
    return `${id} was merged into the main checkout as ${merged.sha}; nothing was pushed.`;
  const waiting = report.waiting.find((w) => w.id === id);
  return waiting ? `${id} was not merged: ${waiting.reason} It waits for the owner.` : '';
}
