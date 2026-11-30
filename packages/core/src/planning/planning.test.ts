import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AgentIdentity } from '../agents/identity.js';
import { TaskGraph } from '../graph/graph.js';
import { createTasks, type NewTaskInput } from '../project/authoring.js';
import { CoopError, loadProjectState, openProject, type Project } from '../project/project.js';
import { NEVER_BREAK } from '../templates/rules.js';
import {
  acceptProposals,
  agentInbox,
  linkFoundTasks,
  markSeen,
  planPrompt,
  readSeen,
  REJECTED_DIR,
  rejectProposals,
  setAgentTaskApproval,
} from './index.js';

let root: string;
const now = new Date('2026-11-30T10:00:00Z');
const claude: AgentIdentity = {
  id: 'claude-code',
  tool: 'claude-code',
  family: 'claude',
  model: null,
  session: 'test',
};

function put(rel: string, text: string) {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), text, 'utf8');
}

function task(id: string, fields: Record<string, string> = {}, body = '') {
  const front = { title: `Task ${id}`, status: 'todo', estimate: '1d', ...fields };
  put(
    `.coop/tasks/${id}-task.md`,
    [
      '---',
      `id: ${id}`,
      ...Object.entries(front).map(([k, v]) => `${k}: ${v}`),
      '---',
      '',
      `# ${id}`,
      '',
      body,
    ].join('\n'),
  );
}

const small = (title: string, extra: Partial<NewTaskInput> = {}): NewTaskInput => ({
  title,
  goal: `${title} works`,
  scope: ['one', 'two', 'three'],
  definitionOfDone: ['a test'],
  dependsOn: [],
  files: [`src/${title.toLowerCase().replaceAll(' ', '-')}/**`],
  estimate: '1d',
  ...extra,
});

async function project(): Promise<Project> {
  return openProject(root);
}

const tasksOf = (p: Project) => loadProjectState(p).tasks.map((t) => t.task);

beforeEach(() => {
  root = join(mkdtempSync(join(tmpdir(), 'coop-planning-')), 'demo');
  put(
    '.coop/config.json',
    JSON.stringify(
      { prefix: 'AP', tasksDir: '.coop/tasks', planFile: '.coop/plan.md', theme: 'dark' },
      null,
      2,
    ),
  );
  put('.coop/plan.md', '# Plan\n');
});
afterEach(() => rmSync(dirname(root), { recursive: true, force: true }));

describe('first plan and feature plans (end to end through createTasks)', () => {
  it('a sample goal gives an epic and small tasks with checklists, proposed, without cycles (DoD)', async () => {
    const p = await project();
    const created = await createTasks(
      p,
      [
        {
          key: 'e',
          kind: 'epic',
          title: 'CSV export',
          scope: [],
          definitionOfDone: [],
          dependsOn: [],
          files: [],
        },
        small('Rows as CSV', { key: 'rows', parent: 'e', estimate: '0.5d' }),
        small('Download route', { key: 'route', parent: 'e', dependsOn: ['rows'] }),
        small('Download button', { parent: 'e', dependsOn: ['route'], estimate: '1.5d' }),
      ],
      claude,
      now,
    );
    expect(created.tasks.map((t) => [t.id, t.status])).toEqual([
      ['AP-E1', 'proposed'],
      ['AP-00', 'proposed'],
      ['AP-01', 'proposed'],
      ['AP-02', 'proposed'],
    ]);
    const tasks = tasksOf(p);
    expect(new TaskGraph(tasks).problems.filter((x) => x.kind === 'cycle')).toEqual([]);
    for (const t of tasks.filter((x) => x.kind === 'task')) {
      expect(['0.5d', '1d', '1.5d']).toContain(t.estimate);
      expect(t.origin).toBe('agent:claude-code');
    }
    const body = readFileSync(
      join(
        root,
        '.coop/tasks',
        readdirSync(join(root, '.coop/tasks')).find((f) => f.startsWith('AP-01')) as string,
      ),
      'utf8',
    );
    expect(body).toMatch(/- \[ \] one\n- \[ \] two\n- \[ \] three/);
  });

  it('a feature plan in an existing project adds an epic with subtasks as todo (approval only for the first plan)', async () => {
    task('AP-00', { status: 'done', merged: 'abc1234' });
    const p = await project();
    const created = await createTasks(
      p,
      [
        {
          key: 'f',
          kind: 'epic',
          title: 'Dark mode',
          scope: [],
          definitionOfDone: [],
          dependsOn: [],
          files: [],
        },
        small('Theme tokens', { key: 't', parent: 'f', dependsOn: ['AP-00'] }),
        small('Theme switch', { parent: 'f', dependsOn: ['t'] }),
      ],
      claude,
      now,
    );
    expect(created.tasks.map((t) => [t.id, t.status])).toEqual([
      ['AP-E1', 'todo'],
      ['AP-01', 'todo'],
      ['AP-02', 'todo'],
    ]);
  });

  it('a task above 2 days is refused with "split it" (DoD)', async () => {
    const p = await project();
    const attempt = createTasks(p, [small('Everything', { estimate: '3d' })], claude, now);
    await expect(attempt).rejects.toBeInstanceOf(CoopError);
    await expect(attempt).rejects.toThrow(/3d is too big for one task — split it/);
    expect(existsSync(join(root, '.coop/tasks'))).toBe(false);
  });
});

describe('the setting "tasks created by agents need my approval"', () => {
  it('turns agent tasks into proposals and keeps every other key of the config', async () => {
    task('AP-00');
    expect(await setAgentTaskApproval(root, { requireApproval: true })).toEqual({
      requireApproval: true,
      requireApprovalForFirstPlan: true,
    });
    const config = JSON.parse(readFileSync(join(root, '.coop/config.json'), 'utf8'));
    expect(config.theme).toBe('dark');
    expect(config.prefix).toBe('AP');
    const p = await project();
    const created = await createTasks(p, [small('Later')], claude, now);
    expect(created.tasks[0]?.status).toBe('proposed');

    await setAgentTaskApproval(root, {
      requireApproval: false,
      requireApprovalForFirstPlan: false,
    });
    const p2 = await project();
    expect((await createTasks(p2, [small('Now')], claude, now)).tasks[0]?.status).toBe('todo');
  });

  it('refuses to rewrite a broken config', async () => {
    put('.coop/config.json', '{ broken');
    await expect(setAgentTaskApproval(root, { requireApproval: true })).rejects.toThrow(
      /fix it first/,
    );
    expect(readFileSync(join(root, '.coop/config.json'), 'utf8')).toBe('{ broken');
  });
});

describe('the owner inbox: proposals and new from agent', () => {
  it('lists proposals and unseen agent tasks; seen ones and merged ones leave the list', async () => {
    task('AP-00', { status: 'proposed', origin: 'agent:claude-code' });
    task('AP-01', { origin: 'agent:antigravity' });
    task('AP-02', { origin: 'agent:antigravity', status: 'done', merged: 'abc1234' });
    task('AP-03', { origin: 'owner' });
    const p = await project();
    const inbox = agentInbox(tasksOf(p), readSeen(root));
    expect(inbox.proposed.map((t) => t.id)).toEqual(['AP-00']);
    expect(inbox.newFromAgent.map((t) => t.id)).toEqual(['AP-01']);
    expect(await markSeen(root, ['ap-01'])).toEqual(['AP-01']);
    expect(await markSeen(root, ['AP-01'])).toEqual([]);
    expect(agentInbox(tasksOf(p), readSeen(root)).newFromAgent).toEqual([]);
  });

  it('accepts proposals one by one or all, and marks them seen', async () => {
    task('AP-00', { status: 'proposed', origin: 'agent:claude-code' });
    task('AP-01', { status: 'proposed', origin: 'agent:claude-code' });
    const p = await project();
    expect(await acceptProposals(p, ['AP-00', 'AP-01'], now)).toEqual(['AP-00', 'AP-01']);
    expect(tasksOf(p).map((t) => t.status)).toEqual(['todo', 'todo']);
    expect([...readSeen(root)]).toEqual(['AP-00', 'AP-01']);
    await expect(acceptProposals(p, ['AP-00'], now)).rejects.toThrow();
  });

  it('rejects proposals into .coop/rejected, but never leaves a task pointing to nothing', async () => {
    task('AP-E1', { status: 'proposed', kind: 'epic', origin: 'agent:claude-code' });
    task('AP-00', { status: 'proposed', parent: 'AP-E1', origin: 'agent:claude-code' });
    task('AP-01', { status: 'proposed', depends_on: '[AP-00]', origin: 'agent:claude-code' });
    task('AP-02', { status: 'todo' });
    const p = await project();
    await expect(rejectProposals(p, ['AP-E1'], now)).rejects.toThrow(/AP-00 depends on AP-E1/);
    await expect(rejectProposals(p, ['AP-02'], now)).rejects.toThrow(/not a proposal/);
    await expect(rejectProposals(p, ['AP-09'], now)).rejects.toThrow(/no task AP-09/);
    expect(await rejectProposals(p, ['AP-E1', 'AP-00', 'AP-01'], now)).toEqual([
      'AP-E1',
      'AP-00',
      'AP-01',
    ]);
    expect(tasksOf(p).map((t) => t.id)).toEqual(['AP-02']);
    expect(readdirSync(join(root, REJECTED_DIR)).sort()).toEqual([
      'AP-00-task.md',
      'AP-01-task.md',
      'AP-E1-task.md',
    ]);
    expect(readFileSync(join(root, '.coop/events.jsonl'), 'utf8')).toContain('proposal rejected');
  });
});

describe('work found during a task', () => {
  const body =
    '## Scope\n\n- [ ] one\n\n## Log (author)\n\n<!-- what was done -->\n\n<!-- Review rounds are appended below by the reviewer -->\n';

  it("puts a line per new task into the log of the agent's task in progress (and nobody else's)", async () => {
    task('AP-00', { status: 'in_progress', author: 'claude-code', author_family: 'claude' }, body);
    task('AP-01', { status: 'in_progress', author: 'antigravity', author_family: 'gemini' }, body);
    const p = await project();
    const created = await createTasks(p, [small('Retry on timeout')], claude, now);
    const id = created.tasks[0]?.id as string;
    const mine = readFileSync(join(root, '.coop/tasks/AP-00-task.md'), 'utf8');
    expect(mine).toContain(
      `## Log (author)\n\n- Found during this task: ${id} — Retry on timeout (new task, todo).`,
    );
    expect(mine.indexOf('Found during this task')).toBeLessThan(mine.indexOf('<!-- Review rounds'));
    expect(readFileSync(join(root, '.coop/tasks/AP-01-task.md'), 'utf8')).not.toContain(
      'Found during',
    );
  });

  it('links nothing for an agent without a task in progress, or for the owner', async () => {
    task('AP-00', { status: 'todo' }, body);
    const p = await project();
    expect(await linkFoundTasks(p, claude, [{ id: 'AP-00', status: 'todo' }])).toEqual([]);
    await createTasks(p, [small('By hand')], null, now);
    expect(readFileSync(join(root, '.coop/tasks/AP-00-task.md'), 'utf8')).not.toContain(
      'Found during',
    );
  });
});

describe('planPrompt', () => {
  const ctx = {
    agent: 'claude-code',
    family: 'claude',
    projectRoot: 'C:\\dev\\shop',
    goal: 'An online shop.\nPayments later.',
  };

  it('asks for one coop_plan call with the sizing rules, the goal quoted, in both languages', () => {
    const en = planPrompt('project', 'en', ctx);
    expect(en).toContain('`C:/dev/shop/.coop/AGENTS.md`');
    expect(en).toContain(`(there are ${NEVER_BREAK.length})`);
    expect(en).toContain('> An online shop.\n> Payments later.');
    expect(en).toContain('**one** `coop_plan` call');
    expect(en).toContain('0.5–1.5 days');
    expect(planPrompt('feature', 'en', ctx)).toContain('Add **one epic** with its subtasks');
    const pl = planPrompt('project', 'pl', ctx);
    expect(pl).toContain('przygotuj pierwszy plan');
    expect(pl).toContain(`(jest ich ${NEVER_BREAK.length})`);
    expect(planPrompt('feature', 'pl', ctx)).toContain('Dodaj **jeden epik**');
  });
});
