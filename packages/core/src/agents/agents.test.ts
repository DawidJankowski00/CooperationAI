import { describe, expect, it } from 'vitest';
import { taskSchema, type Task } from '../tasks/schema.js';
import type { Actor } from '../tasks/state-machine.js';
import { claimsOf, Presence, STALE_AFTER_MS } from './claims.js';
import { declareAgent, defaultFamily, toolOf, type AgentIdentity } from './identity.js';
import { authorFamily, authorize } from './rules.js';
import { whoIsDoingWhat } from './summary.js';

const t = (id: string, fields: Partial<Record<string, unknown>> = {}): Task =>
  taskSchema.parse({ id, title: `Title ${id}`, status: 'todo', ...fields });

const agent = (id: string, family: string): Actor => ({ kind: 'agent', id, family });
const claudeCode = agent('claude-code', 'claude');
const antigravityClaude = agent('antigravity', 'claude');
const antigravityGemini = agent('antigravity', 'gemini');

const written = (fields: Partial<Record<string, unknown>> = {}) =>
  t('CA-01', { status: 'review', author: 'claude-code', author_family: 'claude', ...fields });

describe('the review rule compares model families, not tools', () => {
  it('refuses Antigravity running Claude as reviewer of Claude Code', () => {
    expect(authorize(written(), { type: 'take_review' }, antigravityClaude, [])).toEqual({
      ok: false,
      reason: 'CA-01 was written by a claude model: a model of another family reviews it.',
    });
  });

  it('accepts Antigravity running Gemini as reviewer of Claude Code', () => {
    expect(authorize(written(), { type: 'take_review' }, antigravityGemini, [])).toEqual({
      ok: true,
      changes: { reviewer: 'antigravity', reviewer_family: 'gemini' },
    });
  });

  it('refuses another Claude Code session too', () => {
    expect(
      authorize(written(), { type: 'take_review' }, agent('claude-code-2', 'claude'), []).ok,
    ).toBe(false);
  });

  it('checks the family again at the verdict, in case the file was edited by hand', () => {
    const handEdited = written({ reviewer: 'antigravity', reviewer_family: 'claude' });
    expect(
      authorize(handEdited, { type: 'review', verdict: 'done' }, antigravityGemini, []).ok,
    ).toBe(false);
    const fine = written({ reviewer: 'antigravity', reviewer_family: 'gemini' });
    expect(authorize(fine, { type: 'review', verdict: 'done' }, antigravityGemini, [])).toEqual({
      ok: true,
      changes: { status: 'done' },
    });
  });

  it('uses the fixed family of the author tool when author_family is missing (older files)', () => {
    const old = t('LE-07', { status: 'review', author: 'claude-code' });
    expect(authorFamily(old)).toBe('claude');
    expect(authorize(old, { type: 'take_review' }, antigravityClaude, []).ok).toBe(false);
    expect(authorize(old, { type: 'take_review' }, antigravityGemini, []).ok).toBe(true);
  });

  it('refuses a review while the author family cannot be known', () => {
    const unknown = t('CA-01', { status: 'review', author: 'opencode' });
    expect(authorize(unknown, { type: 'take_review' }, antigravityGemini, [])).toEqual({
      ok: false,
      reason:
        "The model family of CA-01's author (opencode) is unknown: the owner sets author_family first.",
    });
  });

  it('keeps the status rules of the state machine', () => {
    expect(
      authorize(written({ status: 'todo' }), { type: 'take_review' }, antigravityGemini, []).ok,
    ).toBe(false);
  });
});

describe('one task per agent at a time', () => {
  const tasks = [
    t('CA-01', { status: 'in_progress', author: 'claude-code', author_family: 'claude' }),
    t('CA-02'),
    written({ id: 'CA-03', reviewer: 'antigravity', reviewer_family: 'gemini' }),
    t('CA-04', { status: 'review', author: 'codex', author_family: 'gpt' }),
  ];

  it('refuses a second task to an agent that is writing one', () => {
    expect(authorize(tasks[1] as Task, { type: 'take' }, claudeCode, tasks)).toEqual({
      ok: false,
      reason: 'claude-code is already writing CA-01: one task at a time.',
    });
  });

  it('refuses a review to an agent that is reviewing another task', () => {
    expect(authorize(tasks[3] as Task, { type: 'take_review' }, antigravityGemini, tasks)).toEqual({
      ok: false,
      reason: 'antigravity is already reviewing CA-03: one task at a time.',
    });
  });

  it('lets a free agent take a task, and honours a reservation', () => {
    expect(authorize(tasks[1] as Task, { type: 'take' }, agent('codex', 'gpt'), tasks).ok).toBe(
      true,
    );
    const reserved = t('CA-05', { assignee: 'gemini-cli' });
    expect(authorize(reserved, { type: 'take' }, agent('codex', 'gpt'), tasks).ok).toBe(false);
  });

  it('does not count accepted (done) or merged work as held', () => {
    const finished = [
      t('CA-01', { status: 'done', author: 'claude-code', author_family: 'claude' }),
      t('CA-09', { status: 'done', author: 'claude-code', merged: 'abc' }),
    ];
    expect(authorize(t('CA-02'), { type: 'take' }, claudeCode, finished).ok).toBe(true);
  });

  it('lets the owner act regardless of the agent rules', () => {
    expect(authorize(tasks[0] as Task, { type: 'release' }, { kind: 'owner' }, tasks).ok).toBe(
      true,
    );
  });
});

describe('declareAgent', () => {
  it('fills the family of a tool that always runs one', () => {
    expect(declareAgent({ tool: 'claude-code', session: 's1' })).toEqual({
      ok: true,
      agent: {
        id: 'claude-code',
        tool: 'claude-code',
        family: 'claude',
        model: null,
        session: 's1',
      },
    });
  });

  it('refuses a family the tool cannot run', () => {
    expect(declareAgent({ tool: 'claude-code', family: 'gemini', session: 's1' })).toEqual({
      ok: false,
      reason: 'Claude Code always runs claude models, not gemini.',
    });
  });

  it('asks a multi-family tool which family it runs', () => {
    expect(declareAgent({ tool: 'antigravity', session: 's1' }).ok).toBe(false);
    expect(
      declareAgent({ tool: 'antigravity', family: 'claude', model: 'Opus 5.5', session: 's1' }),
    ).toEqual({
      ok: true,
      agent: {
        id: 'antigravity',
        tool: 'antigravity',
        family: 'claude',
        model: 'Opus 5.5',
        session: 's1',
      },
    });
  });

  it('accepts a second session of one tool and unknown tools that say their family', () => {
    expect(declareAgent({ id: 'claude-code-2', tool: 'claude-code', session: 's2' }).ok).toBe(true);
    expect(declareAgent({ id: 'gemini-cli', tool: 'claude-code', session: 's2' }).ok).toBe(false);
    expect(declareAgent({ tool: 'cursor', family: 'other', session: 's3' }).ok).toBe(true);
  });

  it('refuses ids and families that task files could not hold', () => {
    expect(declareAgent({ tool: 'Claude Code', session: 's' }).ok).toBe(false);
    expect(declareAgent({ tool: 'cursor', family: 'GPT 5', session: 's' }).ok).toBe(false);
    expect(declareAgent({ tool: 'codex', session: '' }).ok).toBe(false);
  });

  it('knows the tool of an agent id and the fixed families', () => {
    expect(toolOf('claude-code-2')).toBe('claude-code');
    expect(toolOf('cursor')).toBe('cursor');
    expect([defaultFamily('codex'), defaultFamily('antigravity'), defaultFamily(null)]).toEqual([
      'gpt',
      null,
      null,
    ]);
  });
});

describe('claims and leases', () => {
  const now = new Date('2026-11-29T12:00:00Z');
  const identity = (id: string, family: string): AgentIdentity => ({
    id,
    tool: toolOf(id),
    family,
    model: null,
    session: 's',
  });

  it('reads claims from the task files', () => {
    expect(
      claimsOf([
        t('CA-01', { status: 'in_progress', author: 'claude-code' }),
        t('CA-02', { status: 'repair', author: 'antigravity' }),
        t('CA-03', { status: 'review', author: 'claude-code', reviewer: 'antigravity' }),
        t('CA-04', { status: 'review', author: 'codex' }),
        t('CA-05', { status: 'done', author: 'codex' }),
      ]),
    ).toEqual([
      { taskId: 'CA-01', agentId: 'claude-code', role: 'author', activity: 'writing' },
      { taskId: 'CA-02', agentId: 'antigravity', role: 'author', activity: 'fixing' },
      { taskId: 'CA-03', agentId: 'antigravity', role: 'reviewer', activity: 'reviewing' },
    ]);
  });

  it('is active within 30 minutes of the last sign of life, then stale', () => {
    const presence = new Presence();
    presence.hello(identity('claude-code', 'claude'), new Date(now.getTime() - STALE_AFTER_MS));
    expect(presence.liveness('claude-code', now)).toBe('active');
    expect(presence.liveness('claude-code', new Date(now.getTime() + 1))).toBe('stale');
  });

  it('renews the lease with every call', () => {
    const presence = new Presence();
    presence.hello(identity('claude-code', 'claude'), new Date(now.getTime() - 2 * STALE_AFTER_MS));
    expect(presence.liveness('claude-code', now)).toBe('stale');
    expect(presence.touch('claude-code', now)).toBe(true);
    expect(presence.liveness('claude-code', now)).toBe('active');
    expect(presence.touch('codex', now)).toBe(false);
  });

  it('calls an agent that never said hello unknown, not stale', () => {
    expect(new Presence().liveness('gemini-cli', now)).toBe('unknown');
  });

  it('survives a round trip through JSON', () => {
    const presence = new Presence();
    presence.hello(identity('antigravity', 'gemini'), now);
    const copy = new Presence(JSON.parse(JSON.stringify(presence)) as never);
    expect(copy.get('antigravity')).toEqual(presence.get('antigravity'));
  });
});

describe('who is doing what', () => {
  const now = new Date('2026-11-29T12:00:00Z');

  it('shows busy agents with their task, then free ones, with liveness', () => {
    const presence = new Presence();
    presence.hello(
      { id: 'antigravity', tool: 'antigravity', family: 'gemini', model: 'Gemini 3', session: 'a' },
      now,
    );
    presence.hello({ id: 'codex', tool: 'codex', family: 'gpt', model: null, session: 'b' }, now);
    const tasks = [
      t('CA-02', { status: 'in_progress', author: 'claude-code', author_family: 'claude' }),
      t('CA-03', {
        status: 'review',
        author: 'claude-code',
        author_family: 'claude',
        reviewer: 'antigravity',
      }),
    ];
    expect(whoIsDoingWhat(tasks, presence, now)).toEqual([
      {
        agentId: 'claude-code',
        tool: 'Claude Code',
        family: 'claude',
        model: null,
        liveness: 'unknown',
        lastSeen: null,
        work: [{ taskId: 'CA-02', title: 'Title CA-02', activity: 'writing' }],
      },
      {
        agentId: 'antigravity',
        tool: 'Antigravity',
        family: 'gemini',
        model: 'Gemini 3',
        liveness: 'active',
        lastSeen: now.toISOString(),
        work: [{ taskId: 'CA-03', title: 'Title CA-03', activity: 'reviewing' }],
      },
      {
        agentId: 'codex',
        tool: 'Codex',
        family: 'gpt',
        model: null,
        liveness: 'active',
        lastSeen: now.toISOString(),
        work: [],
      },
    ]);
  });

  it('marks a holder without a recent sign of life as stale', () => {
    const presence = new Presence();
    presence.hello(
      { id: 'claude-code', tool: 'claude-code', family: 'claude', model: null, session: 's' },
      new Date(now.getTime() - 2 * STALE_AFTER_MS),
    );
    const [card] = whoIsDoingWhat(
      [t('CA-02', { status: 'in_progress', author: 'claude-code' })],
      presence,
      now,
    );
    expect(card?.liveness).toBe('stale');
  });
});
