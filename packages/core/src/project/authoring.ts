import { existsSync, readFileSync } from 'node:fs';
import { mkdir, open, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { AgentIdentity } from '../agents/identity.js';
import { parseOwnerQuestions } from '../config/questions.js';
import { appendEvent, eventsLogPath } from '../events/event-log.js';
import { TaskGraph } from '../graph/graph.js';
import { withFileLock, writeFileAtomic } from '../tasks/files.js';
import { formatValue } from '../tasks/front-matter.js';
import { parseTaskFile } from '../tasks/parse.js';
import { taskIdSchema, type Task } from '../tasks/schema.js';
import { linkFoundTasks } from '../planning/found.js';
import { CoopError, loadProjectState, type Project } from './project.js';

/** Main plan §4.5: a task is 0.5–1.5 days; above this it must be split. */
export const MAX_TASK_DAYS = 2;
export const MIN_SCOPE_ITEMS = 3;
export const MAX_SCOPE_ITEMS = 7;

export interface NewTaskInput {
  /** A name the other items of the same plan use to refer to this one (`depends_on`, `parent`). */
  key?: string;
  title: string;
  kind?: 'task' | 'epic';
  area?: string;
  goal?: string;
  scope: string[];
  definitionOfDone: string[];
  /** Task ids, or keys of items in the same call. */
  dependsOn: string[];
  /** An epic id, or the key of an epic in the same call. */
  parent?: string;
  /** Owner question ids (`Q1`), or keys of questions in the same call. */
  blockedBy?: string[];
  files: string[];
  estimate?: string;
}

/**
 * Why a new task breaks the sizing rules (main plan §4.5), as sentences; empty when it is fine.
 * An epic only needs a title. A task needs an estimate of at most 2 days, 3–7 sub-points, the
 * files it changes and a definition of done.
 */
export function sizingProblems(input: NewTaskInput, options: { strict?: boolean } = {}): string[] {
  const strict = options.strict ?? true;
  if (input.kind === 'epic') return input.title.trim() ? [] : ['An epic needs a title.'];
  const problems: string[] = [];
  const name = input.title.trim() || '(untitled)';
  if (!input.title.trim()) problems.push('A task needs a title.');
  if (!input.estimate) {
    if (strict) problems.push(`${name}: give an estimate such as 0.5d or 1d.`);
  } else if (!/^\d+(\.\d+)?d$/.test(input.estimate)) {
    problems.push(`${name}: the estimate is days such as 0.5d or 1d, not "${input.estimate}".`);
  } else if (Number.parseFloat(input.estimate) > MAX_TASK_DAYS) {
    problems.push(
      `${name}: ${input.estimate} is too big for one task — split it into tasks of 0.5–1.5 d, or make an epic with subtasks.`,
    );
  }
  const scope = input.scope.filter((s) => s.trim());
  if ((strict && scope.length < MIN_SCOPE_ITEMS) || scope.length > MAX_SCOPE_ITEMS) {
    problems.push(
      `${name}: list ${MIN_SCOPE_ITEMS}–${MAX_SCOPE_ITEMS} sub-points (scope), not ${scope.length}.`,
    );
  }
  if (strict && input.files.filter((f) => f.trim()).length === 0)
    problems.push(`${name}: name the files it changes (glob patterns).`);
  if (strict && input.definitionOfDone.filter((d) => d.trim()).length === 0)
    problems.push(`${name}: say how it is checked (definition of done).`);
  return problems;
}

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
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

function renderTask(
  id: string,
  input: NewTaskInput,
  resolved: { dependsOn: string[]; parent: string | null; blockedBy: string[] },
  origin: string,
  status: string,
): string {
  const kind = input.kind ?? 'task';
  const scope = input.scope.filter((s) => s.trim()).map((s) => `- [ ] ${oneLine(s)}`);
  const done = input.definitionOfDone.filter((d) => d.trim()).map((d) => `- ${oneLine(d)}`);
  return `---
id: ${id}
title: ${formatValue(oneLine(input.title))}
area: ${input.area ? formatValue(oneLine(input.area)) : ''}
kind: ${kind}
parent: ${resolved.parent ?? ''}
origin: ${origin}
status: ${status}
assignee:
author:
author_family:
reviewer:
reviewer_family:
depends_on: ${list(resolved.dependsOn)}
blocked_by: ${list(resolved.blockedBy)}
files: ${formatValue(input.files.map((f) => f.trim()).filter(Boolean))}
estimate: ${input.estimate ?? ''}
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# ${id} — ${oneLine(input.title)}

## Goal

${input.goal?.trim() || (kind === 'epic' ? 'Groups the subtasks below; done when all of them are merged.' : '<!-- one clear result that can be reviewed on its own -->')}

## Scope

${scope.length ? scope.join('\n') : '- [ ] <!-- 3–7 sub-points -->'}

## Definition of done (besides the common one)

${done.join('\n')}

## Log (author)

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
`;
}

export interface CreatedTask {
  key: string | null;
  id: string;
  file: string;
  status: string;
}

export interface NewQuestionInput {
  key?: string;
  text: string;
}

/**
 * Creates tasks (and the owner questions they wait for) all at once, or nothing: every item is
 * checked first — sizing, references, the resulting graph has no cycle — and only then written.
 * Items refer to each other by `key`. Created by an agent: `origin: agent:<id>`, a line in the log
 * of the task it is writing (if any), and `proposed`
 * when the project wants to approve agent tasks (always for the first plan of a project, by
 * default).
 */
export async function createTasks(
  project: Project,
  items: readonly NewTaskInput[],
  agent: AgentIdentity | null,
  now: Date,
  questions: readonly NewQuestionInput[] = [],
): Promise<{ tasks: CreatedTask[]; questions: { key: string | null; id: string }[] }> {
  if (items.length === 0) throw new CoopError('usage', 'Nothing to create.');
  const problems = items.flatMap((item) => sizingProblems(item, { strict: agent !== null }));
  const keys = [...items.map((i) => i.key), ...questions.map((q) => q.key)].filter(
    (k): k is string => !!k,
  );
  const duplicate = keys.find((k, i) => keys.indexOf(k) !== i);
  if (duplicate) problems.push(`The key "${duplicate}" is used twice.`);
  if (problems.length) throw new CoopError('refused', problems.join('\n'));

  await mkdir(project.tasksDir, { recursive: true });
  return withFileLock(join(project.tasksDir, '.new-tasks'), async () => {
    const state = loadProjectState(project);
    const prefix = project.config.prefix;
    const next = (kind: 'task' | 'epic', taken: Set<string>) => {
      const pattern = new RegExp(`^${prefix}-${kind === 'epic' ? 'E' : ''}(\\d+)$`);
      const used = [...taken]
        .map((id) => pattern.exec(id)?.[1])
        .filter((n): n is string => n !== undefined)
        .map(Number);
      const n = used.length ? Math.max(...used) + 1 : kind === 'epic' ? 1 : 0;
      return kind === 'epic' ? `${prefix}-E${n}` : `${prefix}-${String(n).padStart(2, '0')}`;
    };

    // Ids for the new items and questions.
    const taken = new Set(state.tasks.map((t) => t.task.id));
    const idOf = new Map<string, string>();
    const plan: { item: NewTaskInput; id: string }[] = [];
    for (const item of items) {
      const id = next(item.kind ?? 'task', taken);
      taken.add(id);
      plan.push({ item, id });
      if (item.key) idOf.set(item.key, id);
    }
    const planText = existsSync(project.planFile) ? readFileSync(project.planFile, 'utf8') : '';
    const existingQuestions = parseOwnerQuestions(planText);
    let qn = existingQuestions.length
      ? Math.max(...existingQuestions.map((q) => Number(q.id.slice(1))))
      : 0;
    const newQuestions = questions.map((q) => ({ ...q, id: `Q${++qn}` }));
    for (const q of newQuestions) if (q.key) idOf.set(q.key, q.id);
    const knownQuestions = new Set([
      ...existingQuestions.map((q) => q.id),
      ...newQuestions.map((q) => q.id),
    ]);

    const resolve = (ref: string) => idOf.get(ref) ?? ref.trim().toUpperCase();
    const errors: string[] = [];
    let onlyMissingRefs = true;
    const newTasks: Task[] = [];
    const rendered: {
      id: string;
      key: string | null;
      title: string;
      text: string;
      status: string;
    }[] = [];
    const approval =
      agent !== null &&
      (project.config.agentTasks.requireApproval ||
        (project.config.agentTasks.requireApprovalForFirstPlan && state.tasks.length === 0));
    const status = approval ? 'proposed' : 'todo';
    const origin = agent ? `agent:${agent.id}` : 'owner';

    for (const { item, id } of plan) {
      const dependsOn = item.dependsOn.map(resolve);
      const parent = item.parent ? resolve(item.parent) : null;
      const blockedBy = (item.blockedBy ?? []).map((q) => idOf.get(q) ?? q.trim().toUpperCase());
      for (const dep of [...dependsOn, ...(parent ? [parent] : [])]) {
        if (!taskIdSchema.safeParse(dep).success || !taken.has(dep)) {
          if (!taskIdSchema.safeParse(dep).success) onlyMissingRefs = false;
          errors.push(`${item.title}: "${dep}" is not a task of this project or of this plan.`);
        }
      }
      for (const q of blockedBy)
        if (!knownQuestions.has(q)) {
          onlyMissingRefs = false;
          errors.push(`${item.title}: there is no owner question "${q}".`);
        }
      const text = renderTask(id, item, { dependsOn, parent, blockedBy }, origin, status);
      const parsed = parseTaskFile(text, id);
      if (!parsed.ok) {
        onlyMissingRefs = false;
        errors.push(...parsed.problems.map((p) => `${item.title}: ${p.reason}`));
        continue;
      }
      newTasks.push(parsed.task);
      rendered.push({ id, key: item.key ?? null, title: item.title, text, status });
    }
    if (errors.length === 0) {
      const graph = new TaskGraph([...state.tasks.map((t) => t.task), ...newTasks]);
      for (const problem of graph.problems) {
        if (
          problem.kind === 'cycle' ||
          problem.kind === 'parent_not_epic' ||
          problem.kind === 'missing_parent'
        ) {
          onlyMissingRefs = false;
          errors.push(problem.message);
        }
      }
    }
    if (errors.length)
      throw new CoopError(onlyMissingRefs ? 'not_found' : 'refused', errors.join('\n'));

    // Everything is valid: write the files (new names only, never over an existing file).
    const written: string[] = [];
    try {
      for (const r of rendered) {
        const file = join(project.tasksDir, `${r.id}-${slug(r.title)}.md`);
        const handle = await open(file, 'wx');
        await handle.writeFile(r.text, 'utf8');
        await handle.close();
        written.push(file);
      }
      if (newQuestions.length)
        await addQuestions(
          project,
          newQuestions.map((q) => q.text),
          agent,
        );
    } catch (error) {
      for (const file of written) await rm(file, { force: true });
      throw error;
    }
    for (const r of rendered) {
      await appendEvent(eventsLogPath(project.root), {
        at: now.toISOString(),
        type: 'task_created',
        actor: agent?.id ?? 'owner',
        ...(agent ? { actor_family: agent.family } : {}),
        task_id: r.id,
        to: r.status,
      });
    }
    // Work found during a task: the agent's current task log names the new tasks.
    if (agent) await linkFoundTasks(project, agent, rendered);
    return {
      tasks: rendered.map((r, i) => ({
        key: r.key,
        id: r.id,
        file: written[i] as string,
        status: r.status,
      })),
      questions: newQuestions.map((q) => ({ key: q.key ?? null, id: q.id })),
    };
  });
}

/** For each line: whether it is a fence line or inside a fenced code block. */
function insideFences(lines: readonly string[]): boolean[] {
  let fence: string | null = null;
  return lines.map((line) => {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence === null) {
      if (marker) fence = marker;
      return marker !== undefined;
    }
    if (marker && marker[0] === fence[0] && marker.length >= fence.length && line.trim() === marker)
      fence = null;
    return true;
  });
}

/**
 * Adds owner questions to the last questions section of the plan file (created at the end when
 * missing), each with the next free `Q<n>`. Tasks can then wait for them with `blocked_by`.
 */
export async function addQuestions(
  project: Project,
  texts: readonly string[],
  agent: AgentIdentity | null,
) {
  const cleaned = texts.map(oneLine);
  if (cleaned.some((t) => !t)) throw new CoopError('usage', 'A question cannot be empty.');
  await mkdir(dirname(project.planFile), { recursive: true });
  return withFileLock(project.planFile, async () => {
    const plan = existsSync(project.planFile) ? readFileSync(project.planFile, 'utf8') : '';
    const known = parseOwnerQuestions(plan);
    let n = known.length ? Math.max(...known.map((q) => Number(q.id.slice(1)))) : 0;
    let count = known.length;
    const by = agent ? ` (asked by ${agent.id})` : '';
    const added = cleaned.map((text) => ({ id: `Q${++n}`, text }));
    const items = added.map((q) => `${++count}. **${q.id} — ${q.text}**${by}`);
    const eol = plan.includes('\r\n') ? '\r\n' : '\n';
    const lines = plan === '' ? [] : plan.split(/\r?\n/);
    // Headings inside fenced code blocks (``` or ~~~) are examples, not sections.
    const fenced = insideFences(lines);
    const isHeading = (i: number, pattern: RegExp) =>
      !fenced[i] && pattern.test(lines[i] as string);
    const heading = lines.findLastIndex((_, i) => isHeading(i, /^#{1,6}\s+.*\bquestions\b/i));
    if (heading < 0) {
      while (lines.length && lines[lines.length - 1] === '') lines.pop();
      lines.push(...(lines.length ? [''] : []), '## Open questions (owner)', '', ...items, '');
    } else {
      const level = (/^(#+)/.exec(lines[heading] as string)?.[1] ?? '##').length;
      let end = lines.findIndex(
        (_, i) => i > heading && isHeading(i, new RegExp(`^#{1,${level}}\\s`)),
      );
      if (end < 0) end = lines.length;
      let at = end;
      while (at > heading + 1 && lines[at - 1] === '') at--;
      lines.splice(at, 0, ...items);
    }
    await writeFileAtomic(project.planFile, lines.join(eol).replace(/(\r?\n)?$/, eol));
    for (const q of added) {
      await appendEvent(eventsLogPath(project.root), {
        type: 'question_asked',
        actor: agent?.id ?? 'owner',
        ...(agent ? { actor_family: agent.family } : {}),
        note: `${q.id}: ${q.text}`,
      });
    }
    return added;
  });
}
