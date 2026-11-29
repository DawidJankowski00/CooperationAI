import { existsSync, readFileSync } from 'node:fs';
import { mkdir, open } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import {
  appendEvent,
  eventsLogPath,
  parseOwnerQuestions,
  parseTaskFile,
  taskIdSchema,
  withFileLock,
  writeFileAtomic,
  type AgentIdentity,
} from '@cooperationai/core';
import { CliError, EXIT } from './io.js';
import { loadState, type Project } from './project.js';

/** Main plan §4.5: a task is 0.5–1.5 days; anything above 2 days must be split. */
export const MAX_TASK_DAYS = 2;

export interface NewTaskInput {
  title: string;
  area?: string;
  dependsOn: string[];
  files: string[];
  estimate?: string;
  scope: string[];
  goal?: string;
  parent?: string;
  epic?: boolean;
}

/** A file-name part from a title: "Łódź: progress view!" → "lodz-progress-view". */
const slug = (title: string) =>
  title
    .toLowerCase()
    // ł has no decomposed form, so NFKD alone would drop it.
    .replaceAll('ł', 'l')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '') || 'task';

const list = (items: readonly string[]) => `[${items.join(', ')}]`;

/**
 * Writes a new task file with the next free number and the template's layout. Created by an
 * agent: `origin: agent:<id>`, and `proposed` when the project wants to approve agent tasks.
 */
export async function createTask(
  project: Project,
  input: NewTaskInput,
  agent: AgentIdentity | null,
) {
  const title = input.title.trim();
  if (!title) throw new CliError(EXIT.usage, 'A task needs a title (--title).');
  const kind = input.epic ? 'epic' : 'task';
  if (kind === 'task') {
    if (input.estimate) {
      const daysValue = Number.parseFloat(input.estimate);
      if (!/^\d+(\.\d+)?d$/.test(input.estimate))
        throw new CliError(EXIT.usage, 'The estimate is days such as 0.5d or 1d.');
      if (daysValue > MAX_TASK_DAYS) {
        throw new CliError(
          EXIT.refused,
          `${input.estimate} is too big for one task: split it into tasks of 0.5–1.5 d (or make an epic with --epic).`,
        );
      }
    }
    if (agent && (input.scope.length < 3 || input.files.length === 0 || !input.estimate)) {
      throw new CliError(
        EXIT.refused,
        'A task created by an agent needs 3–7 sub-points (--scope "a;b;c"), its files (--files) and an estimate (--estimate).',
      );
    }
    if (input.scope.length > 7)
      throw new CliError(EXIT.refused, 'At most 7 sub-points: split the task.');
  }
  const state = loadState(project);
  for (const dep of [...input.dependsOn, ...(input.parent ? [input.parent] : [])]) {
    if (!taskIdSchema.safeParse(dep).success)
      throw new CliError(EXIT.usage, `"${dep}" is not a task id.`);
    if (!state.graph.get(dep)) throw new CliError(EXIT.notFound, `There is no task ${dep}.`);
  }

  await mkdir(project.tasksDir, { recursive: true });
  return withFileLock(join(project.tasksDir, '.new-task'), async () => {
    const prefix = project.config.prefix;
    const pattern = new RegExp(`^${prefix}-${kind === 'epic' ? 'E' : ''}(\\d+)`);
    const fresh = loadState(project);
    const used = fresh.tasks
      .map((t) => pattern.exec(t.task.id)?.[1])
      .filter((n): n is string => n !== undefined)
      .map(Number);
    const next = used.length ? Math.max(...used) + 1 : kind === 'epic' ? 1 : 0;
    const id =
      kind === 'epic' ? `${prefix}-E${next}` : `${prefix}-${String(next).padStart(2, '0')}`;
    const approval = project.config.agentTasks.requireApproval && agent !== null;
    const text = `---
id: ${id}
title: ${title}
area: ${input.area ?? ''}
kind: ${kind}
parent: ${input.parent ?? ''}
origin: ${agent ? `agent:${agent.id}` : 'owner'}
status: ${approval ? 'proposed' : 'todo'}
assignee:
author:
author_family:
reviewer:
reviewer_family:
depends_on: ${list(input.dependsOn)}
blocked_by: []
files: ${list(input.files)}
estimate: ${input.estimate ?? ''}
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# ${id} — ${title}

## Goal

${input.goal?.trim() || '<!-- one clear result that can be reviewed on its own -->'}

## Scope

${input.scope.length ? input.scope.map((s) => `- [ ] ${s.trim()}`).join('\n') : '- [ ] <!-- 3–7 sub-points -->'}

## Definition of done (besides the common one)

## Log (author)

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
`;
    const parsed = parseTaskFile(text);
    if (!parsed.ok) throw new CliError(EXIT.usage, parsed.problems.map((p) => p.reason).join(' '));
    const file = join(project.tasksDir, `${id}-${slug(title)}.md`);
    const handle = await open(file, 'wx');
    await handle.writeFile(text, 'utf8');
    await handle.close();
    await appendEvent(eventsLogPath(project.root), {
      type: 'task_created',
      actor: agent?.id ?? 'owner',
      ...(agent ? { actor_family: agent.family } : {}),
      task_id: id,
      to: parsed.task.status,
    });
    return { id, file, status: parsed.task.status };
  });
}

/**
 * Adds an owner question to the plan's questions section (created at the end when missing), with
 * the next free `Q<n>`. Tasks can then wait for it with `blocked_by: [Qn]`.
 */
export async function askOwner(project: Project, question: string, agent: AgentIdentity | null) {
  const text = question.trim().replace(/\s+/g, ' ');
  if (!text) throw new CliError(EXIT.usage, 'Write the question: coop ask "…".');
  await mkdir(dirname(project.planFile), { recursive: true });
  return withFileLock(project.planFile, async () => {
    const plan = existsSync(project.planFile) ? readFileSync(project.planFile, 'utf8') : '';
    const numbers = parseOwnerQuestions(plan).map((q) => Number(q.id.slice(1)));
    const id = `Q${numbers.length ? Math.max(...numbers) + 1 : 1}`;
    const by = agent ? ` (asked by ${agent.id})` : '';
    const item = `${numbers.length + 1}. **${id} — ${text}**${by}`;
    const eol = plan.includes('\r\n') ? '\r\n' : '\n';
    const lines = plan === '' ? [] : plan.split(/\r?\n/);
    const heading = lines.findLastIndex((l) => /^#{1,6}\s+.*\bquestions\b/i.test(l));
    if (heading < 0) {
      while (lines.length && lines[lines.length - 1] === '') lines.pop();
      lines.push(...(lines.length ? [''] : []), '## Open questions (owner)', '', item, '');
    } else {
      const level = (/^(#+)/.exec(lines[heading] as string)?.[1] ?? '##').length;
      let end = lines.findIndex((l, i) => i > heading && new RegExp(`^#{1,${level}}\\s`).test(l));
      if (end < 0) end = lines.length;
      let at = end;
      while (at > heading + 1 && lines[at - 1] === '') at--;
      lines.splice(at, 0, item);
    }
    await writeFileAtomic(project.planFile, lines.join(eol).replace(/(\r?\n)?$/, eol));
    await appendEvent(eventsLogPath(project.root), {
      type: 'question_asked',
      actor: agent?.id ?? 'owner',
      ...(agent ? { actor_family: agent.family } : {}),
      note: `${id}: ${text}`,
    });
    return { id, text };
  });
}
