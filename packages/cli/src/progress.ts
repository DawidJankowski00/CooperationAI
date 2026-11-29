import { existsSync, readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { basename, join } from 'node:path';
import {
  computeProgress,
  declareAgent,
  toolOf,
  Presence,
  scopeChecklist,
  whoIsDoingWhat,
  writeFileAtomic,
  type Progress,
  type TaskState,
} from '@cooperationai/core';
import type { Project, ProjectState } from './project.js';

const NOTES_START = '<!-- notes:start -->';
const NOTES_END = '<!-- notes:end -->';

/** The plain words the page uses for each state. */
export const STATE_LABEL: Record<TaskState, string> = {
  merged: 'merged',
  done: 'accepted, to merge',
  review: 'to review — by another model family',
  repair: 'being fixed',
  in_progress: 'being written',
  ready: 'ready to take',
  waiting: 'waiting',
  blocked: 'blocked',
  proposed: 'proposed — to accept',
};

export interface ProgressView {
  projectName: string;
  generatedAt: string;
  progress: Progress;
  agents: { agentId: string; tool: string; family: string | null; doing: string }[];
  yourMove: string[];
  steps: {
    step: number;
    tasks: {
      id: string;
      title: string;
      state: TaskState;
      note: string;
      checklist: string | null;
    }[];
  }[];
  merged: { id: string; title: string; estimate: string | null; merged: string }[];
  notes: string;
}

/** "**Q1 — which port?** Recommendation: …" → "which port? Recommendation: …" */
export const questionText = (text: string) =>
  text
    .replace(/\*\*/g, '')
    .replace(/^Q\d+\s*[—–-]\s*/, '')
    .trim();

const days = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 1 })} d`;

/** Everything both progress files show, computed once. */
export function progressView(
  project: Project,
  state: ProjectState,
  now: Date,
  notes: string,
): ProgressView {
  const { graph } = state;
  const progress = computeProgress(graph, { areaOrder: project.config.areas });
  const bodies = new Map(state.tasks.map((t) => [t.task.id, t.body]));
  const tasks = graph.uniqueTasks();

  // Agents known from the task files appear even while they hold nothing ("free"), as the
  // CLI has no presence data; the server (CA-05) adds liveness.
  const presence = new Presence();
  const seen = new Set<string>();
  for (const t of tasks) {
    for (const [id, family] of [
      [t.author, t.author_family],
      [t.reviewer, t.reviewer_family],
    ] as const) {
      if (id === null || seen.has(id)) continue;
      const declared = declareAgent({
        id,
        tool: toolOf(id),
        session: 'files',
        ...(family ? { family } : {}),
      });
      if (declared.ok) {
        presence.hello(declared.agent, new Date(0));
        seen.add(id);
      }
    }
  }
  const agents = whoIsDoingWhat(tasks, presence, now).map((card) => ({
    agentId: card.agentId,
    tool: card.tool,
    family: card.family,
    doing:
      card.work.length === 0
        ? 'free — can take a ready task'
        : card.work.map((w) => `${w.activity} ${w.taskId} (${w.title})`).join('; '),
  }));

  const yourMove = [
    ...state.questions
      .filter((q) => !q.answered)
      .map((q) => `Answer ${q.id}: ${questionText(q.text)}`),
    ...tasks.filter((t) => graph.state(t.id) === 'done').map((t) => `Merge ${t.id} — ${t.title}`),
    ...tasks
      .filter((t) => graph.state(t.id) === 'blocked')
      .map((t) => `Decide ${t.id}: ${t.blocked_reason ?? 'blocked'}`),
    ...tasks
      .filter((t) => t.status === 'proposed')
      .map((t) => `Accept or reject ${t.id} — ${t.title}`),
    ...graph.problems.map((p) => `Fix: ${p.message}`),
    ...state.problems.map((p) => `Fix ${p.file}:${p.line} — ${p.reason}`),
  ];

  const note = (id: string): string => {
    const task = graph.get(id);
    if (!task) return '';
    const s = graph.state(id);
    if (s === 'in_progress') return `${task.author ?? '?'} is writing it`;
    if (s === 'review')
      return task.reviewer
        ? `${task.reviewer} is reviewing it (round ${task.round + 1})`
        : `waits for a reviewer of another family than ${task.author_family ?? task.author ?? '?'}`;
    if (s === 'repair') return `${task.author ?? '?'} is fixing the review findings`;
    if (s === 'done') return 'accepted — waiting for the merge';
    if (s === 'blocked') return `blocked: ${task.blocked_reason ?? ''}`;
    const waits = graph.waits(id);
    const parts = [];
    if (waits.tasks.length) parts.push(`after ${waits.tasks.join(', ')}`);
    if (waits.questions.length) parts.push(`waits for an answer to ${waits.questions.join(', ')}`);
    return parts.join('; ') || 'can start now';
  };

  const steps = graph.queue().map((list, step) => ({
    step,
    tasks: list.map((t) => {
      const check = scopeChecklist(bodies.get(t.id) ?? '');
      return {
        id: t.id,
        title: t.title,
        state: graph.state(t.id),
        note: note(t.id),
        checklist: check.total > 0 ? `${check.done}/${check.total}` : null,
      };
    }),
  }));

  return {
    projectName: basename(project.root) || 'project',
    generatedAt: now.toISOString().slice(0, 16).replace('T', ' ') + ' UTC',
    progress,
    agents,
    yourMove,
    steps,
    merged: tasks
      .filter((t) => t.kind === 'task' && graph.state(t.id) === 'merged')
      .map((t) => ({ id: t.id, title: t.title, estimate: t.estimate, merged: t.merged ?? '' })),
    notes,
  };
}

const bar = (percent: number, cells: number) => {
  const filled = Math.round((cells * percent) / 100);
  return '#'.repeat(filled) + '.'.repeat(cells - filled);
};

export function renderMarkdown(view: ProgressView): string {
  const p = view.progress;
  const out: string[] = [];
  out.push(`# ${view.projectName} — progress`, '');
  out.push(
    `Updated ${view.generatedAt}. Generated from the task files by \`coop progress\` — only the **Notes** at the end are edited by hand.`,
    '',
  );
  out.push('## At a glance', '', '```');
  out.push(
    `Merged work  [${bar(p.percent, 30)}] ${String(p.percent).padStart(3)} %   ${days(p.mergedDays)} of ${days(p.totalDays)}`,
  );
  out.push(
    `Accepted     ${String(p.percentAccepted).padStart(36)} %   ${days(p.acceptedDays)} (merged + waiting for the merge)`,
    '',
  );
  for (const s of [
    'merged',
    'done',
    'review',
    'repair',
    'in_progress',
    'ready',
    'waiting',
    'blocked',
  ] as TaskState[]) {
    out.push(`  ${STATE_LABEL[s].padEnd(38)} ${p.counts[s]}`);
  }
  out.push('```', '');
  out.push('## Your move (owner)', '');
  out.push(
    ...(view.yourMove.length
      ? view.yourMove.map((m) => `- ${m}`)
      : ['Nothing — the agents can go on.']),
    '',
  );
  out.push('## Who is doing what', '');
  out.push(
    ...(view.agents.length
      ? view.agents.map(
          (a) => `- **${a.agentId}** (${a.family ?? 'family declared per session'}) — ${a.doing}`,
        )
      : ['No agent has taken a task yet.']),
    '',
  );
  out.push(
    '## Queue',
    '',
    'Step 0 is in work now; step 1 comes next; step N comes after the step before it. Each task says whether it can start now.',
    '',
  );
  for (const step of view.steps) {
    out.push(`### Step ${step.step}`, '');
    for (const t of step.tasks)
      out.push(
        `- **${t.id}** ${t.title} — ${STATE_LABEL[t.state]}; ${t.note}${t.checklist ? ` · ${t.checklist}` : ''}`,
      );
    out.push('');
  }
  if (p.areas.length) {
    out.push('## Progress by area', '', '```');
    const width = Math.max(...p.areas.map((a) => a.area.length));
    for (const a of p.areas)
      out.push(
        `${a.area.padEnd(width)}  [${bar(a.percent, 12)}] ${String(a.percent).padStart(3)} %  ${a.ids.join(' ')}`,
      );
    out.push('```', '');
  }
  if (p.epics.length) {
    out.push('## Epics', '');
    for (const e of p.epics)
      out.push(
        `- **${e.id}** ${e.title} — ${e.percent} % (${days(e.mergedDays)} of ${days(e.totalDays)})`,
      );
    out.push('');
  }
  out.push(`## Merged (${view.merged.length})`, '');
  out.push(
    ...view.merged.map((m) => `- ${m.id} ${m.title}, ${m.estimate ?? '1d?'} — ${m.merged}`),
    '',
  );
  out.push('## Notes', '', NOTES_START, view.notes.trim(), NOTES_END, '');
  return out.join('\n');
}

const esc = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const CHIP: Record<TaskState, string> = {
  merged: 'ok',
  done: 'ok',
  review: 'warn',
  repair: 'work',
  in_progress: 'work',
  ready: 'accent',
  waiting: 'wait',
  blocked: 'bad',
  proposed: 'wait',
};

/** The page: plain HTML that reloads itself every minute, light and dark, no scripts. */
export function renderHtml(view: ProgressView): string {
  const p = view.progress;
  const task = (t: ProgressView['steps'][number]['tasks'][number]) =>
    `<div class="task s-${CHIP[t.state]}"><span class="id">${esc(t.id)}</span><span>${esc(t.title)}</span><span class="chip">${esc(STATE_LABEL[t.state])}</span><span class="note">${esc(t.note)}${t.checklist ? ` · ${esc(t.checklist)}` : ''}</span></div>`;
  const barHtml = (percent: number) =>
    `<div class="bar" role="img" aria-label="${percent} %"><span style="width:${percent}%"></span></div>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="60">
<title>${esc(view.projectName)} — progress</title>
<style>
:root{--bg:#f6f7f9;--card:#fff;--text:#1d2330;--muted:#5a6373;--line:#dfe3e8;--ok:#1f8a4c;--warn:#b26a00;--work:#2557c7;--accent:#2557c7;--wait:#6b7484;--bad:#c62828}
@media (prefers-color-scheme:dark){:root{--bg:#14171c;--card:#1d2129;--text:#e8ebf0;--muted:#a3acba;--line:#2f3540;--ok:#4cc27d;--warn:#f0a43a;--work:#8fb0ff;--accent:#8fb0ff;--wait:#8a93a3;--bad:#ff6b6b}}
*{box-sizing:border-box}body{margin:0;font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;background:var(--bg);color:var(--text)}
main{max-width:980px;margin:0 auto;padding:28px 20px 60px}h1{font-size:24px;margin:0 0 4px}h2{font-size:17px;margin:32px 0 12px}h3{font-size:13px;margin:18px 0 8px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}
.muted{color:var(--muted);font-size:13px}.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:16px 18px}
.bar{height:10px;background:var(--line);border-radius:5px;overflow:hidden}.bar>span{display:block;height:100%;background:var(--ok)}
.big{display:flex;align-items:baseline;gap:12px;margin-bottom:10px}.big b{font-size:30px}.counts{display:flex;flex-wrap:wrap;gap:6px 18px;margin-top:12px;font-size:14px}
.people{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px}
.task{display:grid;grid-template-columns:70px 1fr auto;gap:4px 12px;align-items:center;background:var(--card);border:1px solid var(--line);border-left:4px solid var(--wait);border-radius:8px;padding:10px 14px;margin:6px 0}
.task .id{font-weight:700;font-variant-numeric:tabular-nums}.task .note{grid-column:2/4;color:var(--muted);font-size:13px}
.chip{font-size:12px;padding:2px 8px;border-radius:10px;border:1px solid currentColor;white-space:nowrap}
.s-ok{border-left-color:var(--ok)}.s-ok .chip{color:var(--ok)}.s-warn{border-left-color:var(--warn)}.s-warn .chip{color:var(--warn)}
.s-work{border-left-color:var(--work)}.s-work .chip{color:var(--work)}.s-accent{border-left-color:var(--accent)}.s-accent .chip{color:var(--accent)}
.s-wait .chip{color:var(--wait)}.s-bad{border-left-color:var(--bad)}.s-bad .chip{color:var(--bad)}
table{width:100%;border-collapse:collapse;font-size:14px}td{padding:6px 4px;border-bottom:1px solid var(--line)}td.area{width:190px}td.barcell{width:40%}td.pct{width:50px;text-align:right}td.ids{color:var(--muted);font-size:13px}
pre.notes{white-space:pre-wrap;margin:0;font:inherit}
</style></head><body><main>
<h1>${esc(view.projectName)} — progress</h1>
<div class="muted">Updated ${esc(view.generatedAt)} from the task files · the page reloads every minute · regenerate with <code>coop progress</code></div>
<h2>At a glance</h2><div class="card">
<div class="big"><b>${p.percent} %</b><span>${days(p.mergedDays)} of ${days(p.totalDays)} of work merged · ${p.percentAccepted} % accepted</span></div>
${barHtml(p.percent)}
<div class="counts">${(
    [
      'merged',
      'done',
      'review',
      'repair',
      'in_progress',
      'ready',
      'waiting',
      'blocked',
    ] as TaskState[]
  )
    .map((s) => `<span><b>${p.counts[s]}</b> ${esc(STATE_LABEL[s])}</span>`)
    .join('')}</div></div>
<h2>Your move</h2><div class="card">${view.yourMove.length ? `<ul>${view.yourMove.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>` : '<div>Nothing — the agents can go on.</div>'}</div>
<h2>Who is doing what</h2><div class="people">${view.agents.length ? view.agents.map((a) => `<div class="card"><b>${esc(a.agentId)}</b> <span class="muted">${esc(a.family ?? 'family per session')}</span><div>${esc(a.doing)}</div></div>`).join('') : '<div class="card">No agent has taken a task yet.</div>'}</div>
<h2>Queue — what comes next, in order</h2>
<div class="muted">Tasks in the same step can run at the same time (one per agent) when their files do not overlap.</div>
${view.steps.map((s) => `<h3>Step ${s.step}${s.step === 0 ? ' · in work now' : s.step === 1 ? ' · next' : ''}</h3>${s.tasks.map(task).join('')}`).join('\n')}
${p.areas.length ? `<h2>Progress by area</h2><div class="card"><table>${p.areas.map((a) => `<tr><td class="area">${esc(a.area)}</td><td class="barcell">${barHtml(a.percent)}</td><td class="pct">${a.percent} %</td><td class="ids">${esc(a.ids.join(' '))}</td></tr>`).join('')}</table></div>` : ''}
${p.epics.length ? `<h2>Epics</h2><div class="card"><table>${p.epics.map((e) => `<tr><td class="area">${esc(e.id)} ${esc(e.title)}</td><td class="barcell">${barHtml(e.percent)}</td><td class="pct">${e.percent} %</td><td class="ids">${esc(e.ids.join(' '))}</td></tr>`).join('')}</table></div>` : ''}
<h2>Merged · ${view.merged.length}</h2>
${view.merged.map((m) => `<div class="task s-ok"><span class="id">${esc(m.id)}</span><span>${esc(m.title)}</span><span class="chip">merged</span></div>`).join('')}
<h2>Notes</h2><div class="card"><pre class="notes">${esc(view.notes.trim())}</pre><div class="muted" style="margin-top:8px">Edited by hand in the Notes section of PROGRESS.md.</div></div>
</main></body></html>
`;
}

/** The hand-written notes kept between runs. */
export function readNotes(mdPath: string): string {
  if (!existsSync(mdPath)) return '';
  const text = readFileSync(mdPath, 'utf8');
  const start = text.indexOf(NOTES_START);
  const end = text.indexOf(NOTES_END);
  return start >= 0 && end > start ? text.slice(start + NOTES_START.length, end).trim() : '';
}

/** Writes `.coop/PROGRESS.md` and `.coop/PROGRESS.html`, keeping the notes. */
export async function writeProgress(project: Project, state: ProjectState, now: Date) {
  await mkdir(project.coopDir, { recursive: true });
  const md = join(project.coopDir, 'PROGRESS.md');
  const html = join(project.coopDir, 'PROGRESS.html');
  const view = progressView(project, state, now, readNotes(md));
  await writeFileAtomic(md, renderMarkdown(view));
  await writeFileAtomic(html, renderHtml(view));
  return { md, html, view };
}
