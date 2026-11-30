import type { AgentIdentity } from '../agents/identity.js';
import { loadProjectState, type Project } from '../project/project.js';
import { appendToLog } from '../project/workflow.js';
import { updateTaskFile } from '../tasks/files.js';

/**
 * Work found during a task (main plan §4.5): when an agent creates tasks while it writes or
 * repairs one, a line per new task goes into that task's log, so the reviewer sees it and knows
 * the work was not done inside it. Returns the ids of the tasks whose log got the note.
 */
export async function linkFoundTasks(
  project: Project,
  agent: AgentIdentity,
  created: readonly { id: string; status: string }[],
): Promise<string[]> {
  if (created.length === 0) return [];
  const state = loadProjectState(project);
  const newIds = new Set(created.map((c) => c.id));
  const titles = new Map(state.tasks.map((t) => [t.task.id, t.task.title]));
  const current = state.tasks.filter(
    (t) =>
      t.task.author === agent.id &&
      (t.task.status === 'in_progress' || t.task.status === 'repair') &&
      !newIds.has(t.task.id),
  );
  const lines = created.map(
    (c) => `- Found during this task: ${c.id} — ${titles.get(c.id) ?? ''} (new task, ${c.status}).`,
  );
  for (const loaded of current) {
    await updateTaskFile(loaded.file, (document) => {
      document.body = appendToLog(document.body, lines.join('\n'));
    });
  }
  return current.map((t) => t.task.id);
}
