import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { authorize } from '../agents/rules.js';
import { setWorkMode } from '../planning/settings.js';
import { taskSchema, type Task } from '../tasks/schema.js';
import { transition, type Actor } from '../tasks/state-machine.js';
import { rolePrompt } from '../templates/prompts.js';
import { renderRulesFile } from '../templates/rules.js';
import { defaultProjectConfig, parseProjectConfig } from './project-config.js';
import { WORK_MODES, workModeNote, workModePolicy, type WorkMode } from './work-mode.js';

const claude: Actor = { kind: 'agent', id: 'claude-code', family: 'claude' };
const task = (fields: Record<string, unknown>): Task =>
  taskSchema.parse({ id: 'CA-01', title: 'T', author: 'claude-code', ...fields });

/** What the owner asked for, written out independently of the table in the code. */
const EXPECTED: Record<WorkMode, { tests: string; review: boolean; autoMerge: boolean }> = {
  safe: { tests: 'required', review: true, autoMerge: false },
  no_tests: { tests: 'never', review: true, autoMerge: false },
  turbo_auto: { tests: 'agent', review: false, autoMerge: false },
  turbo: { tests: 'never', review: false, autoMerge: false },
  turbo_plus: { tests: 'never', review: false, autoMerge: true },
};

describe('work modes (CA-46)', () => {
  it('knows the five modes; safe is the default and an unknown one is refused', () => {
    expect(Object.fromEntries(WORK_MODES.map((m) => [m, workModePolicy(m)]))).toEqual(EXPECTED);
    expect(defaultProjectConfig().workMode).toBe('safe');
    expect(parseProjectConfig('{"workMode":"yolo"}').ok).toBe(false);
  });

  it.each(WORK_MODES)('%s: handing in goes to review only when the mode has reviews', (mode) => {
    const status = EXPECTED[mode].review ? 'review' : 'done';
    const kept = mode === 'safe' ? {} : { work_mode: mode };
    expect(transition(task({ status: 'in_progress' }), { type: 'submit' }, claude, mode)).toEqual({
      ok: true,
      changes: { status, ...kept },
    });
    expect(
      authorize(task({ status: 'repair' }), { type: 'repair_done' }, claude, [], mode),
    ).toEqual({ ok: true, changes: { status, round: 1, ...kept } });
  });

  it('forgets an older mode when handed in under safe, and when the task goes back to the queue', () => {
    expect(
      transition(task({ status: 'in_progress', work_mode: 'turbo' }), { type: 'submit' }, claude),
    ).toEqual({ ok: true, changes: { status: 'review', work_mode: null } });
    expect(
      transition(
        task({ status: 'done', work_mode: 'turbo' }),
        { type: 'set_status', to: 'todo' },
        { kind: 'owner' },
      ),
    ).toMatchObject({ ok: true, changes: { status: 'todo', work_mode: null } });
  });

  it('a mode without reviews does not let a family review its own work', () => {
    const own = task({ status: 'review', author_family: 'claude' });
    const other: Actor = { kind: 'agent', id: 'antigravity', family: 'claude' };
    expect(authorize(own, { type: 'take_review' }, other, [], 'turbo').ok).toBe(false);
  });

  it('tells agents what the mode asks of them, in both languages; nothing extra in safe', () => {
    const ctx = {
      agent: 'claude-code',
      family: 'claude',
      taskId: 'CA-01',
      taskTitle: 'T',
      projectRoot: 'C:\\p',
    };
    expect(rolePrompt('author', 'en', { ...ctx, workMode: 'safe' })).toBe(
      rolePrompt('author', 'en', ctx),
    );
    expect(workModeNote('no_tests', 'author')).toMatch(/Do not run tests/);
    expect(workModeNote('no_tests', 'author')).not.toMatch(/Nobody reviews/);
    expect(workModeNote('no_tests', 'reviewer')).toMatch(/review by reading/);
    expect(workModeNote('turbo_auto', 'author')).toMatch(/You decide whether to run tests/);
    expect(workModeNote('turbo', 'author')).toMatch(/Do not run tests.*Nobody reviews/);
    expect(workModeNote('turbo', 'author')).not.toMatch(/merges your branch/);
    expect(rolePrompt('author', 'pl', { ...ctx, workMode: 'turbo_plus' })).toMatch(
      /Turbo plus.*Nie uruchamiaj testów.*od razu scala/,
    );
    const rules = renderRulesFile({ name: 'P', prefix: 'CA', tasksDir: 't', planFile: 'p' });
    for (const mode of WORK_MODES) expect(rules).toContain(`| \`${mode}\` |`);
  });

  it('is saved without touching the other settings', async () => {
    const root = mkdtempSync(join(tmpdir(), 'coop-mode-'));
    try {
      mkdirSync(join(root, '.coop'));
      const file = join(root, '.coop', 'config.json');
      writeFileSync(file, '{"prefix":"GA","own":{"x":1}}');
      expect(await setWorkMode(root, 'turbo')).toBe('turbo');
      expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({
        prefix: 'GA',
        own: { x: 1 },
        workMode: 'turbo',
      });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
