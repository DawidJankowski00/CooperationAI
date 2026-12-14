import { describe, expect, it } from 'vitest';
import { taskSchema, TASK_STATUSES, type Task, type TaskStatus } from './schema.js';
import { transition, type Actor, type TaskAction } from './state-machine.js';

const owner: Actor = { kind: 'owner' };
const claude: Actor = { kind: 'agent', id: 'claude-code', family: 'claude' };
const gemini: Actor = { kind: 'agent', id: 'antigravity', family: 'gemini' };

const task = (fields: Partial<Record<string, unknown>> = {}): Task =>
  taskSchema.parse({ id: 'CA-01', title: 'T', status: 'todo', ...fields });

/**
 * The expected rules, written out independently of TRANSITIONS: for each action, the statuses it
 * starts from, who does it, and the task state it needs. Any other combination must be refused.
 */
const expected: {
  action: TaskAction;
  from: TaskStatus[];
  actor: Actor;
  fields?: Record<string, unknown>;
}[] = [
  { action: { type: 'accept' }, from: ['proposed'], actor: owner },
  { action: { type: 'take' }, from: ['todo'], actor: claude },
  {
    action: { type: 'submit' },
    from: ['in_progress'],
    actor: claude,
    fields: { author: 'claude-code' },
  },
  {
    action: { type: 'take_review' },
    from: ['review'],
    actor: gemini,
    fields: { author: 'claude-code' },
  },
  {
    action: { type: 'review', verdict: 'done' },
    from: ['review'],
    actor: gemini,
    fields: { author: 'claude-code', reviewer: 'antigravity' },
  },
  {
    action: { type: 'repair_done' },
    from: ['repair'],
    actor: claude,
    fields: { author: 'claude-code' },
  },
  { action: { type: 'release' }, from: ['in_progress', 'review'], actor: owner },
  {
    action: { type: 'block', reason: 'owner decides' },
    from: ['proposed', 'todo', 'in_progress', 'review', 'repair', 'done'],
    actor: owner,
  },
  { action: { type: 'unblock', to: 'todo' }, from: ['blocked'], actor: owner },
  { action: { type: 'merge', sha: 'abc1234' }, from: ['done'], actor: owner },
  {
    action: { type: 'set_status', to: 'done' },
    from: ['proposed', 'todo', 'in_progress', 'review', 'repair', 'blocked'],
    actor: owner,
  },
];

describe('status rules', () => {
  for (const { action, from, actor, fields } of expected) {
    for (const status of TASK_STATUSES) {
      const allowed = from.includes(status);
      it(`${action.type} from ${status} is ${allowed ? 'allowed' : 'refused'}`, () => {
        expect(transition(task({ ...fields, status }), action, actor).ok).toBe(allowed);
      });
    }

    it(`${action.type} is refused for the wrong kind of actor`, () => {
      const other: Actor = actor.kind === 'owner' ? claude : owner;
      expect(transition(task({ ...fields, status: from[0] }), action, other).ok).toBe(false);
    });

    it(`${action.type} is refused on a merged task`, () => {
      expect(
        transition(task({ ...fields, status: from[0], merged: 'abc' }), action, actor).ok,
      ).toBe(false);
    });
  }
});

describe('take', () => {
  it('fills the author and the model family', () => {
    expect(transition(task(), { type: 'take' }, claude)).toEqual({
      ok: true,
      changes: { status: 'in_progress', author: 'claude-code', author_family: 'claude' },
    });
  });

  it('honours a reservation for another agent', () => {
    const result = transition(task({ assignee: 'antigravity' }), { type: 'take' }, claude);
    expect(result).toEqual({ ok: false, reason: 'CA-01 is reserved for antigravity.' });
    expect(transition(task({ assignee: 'antigravity' }), { type: 'take' }, gemini).ok).toBe(true);
  });
});

describe('author-only steps', () => {
  it('refuses submit and repair_done by someone other than the author', () => {
    expect(
      transition(task({ status: 'in_progress', author: 'claude-code' }), { type: 'submit' }, gemini)
        .ok,
    ).toBe(false);
    expect(
      transition(task({ status: 'repair', author: 'claude-code' }), { type: 'repair_done' }, gemini)
        .ok,
    ).toBe(false);
  });

  it('counts the round when the repair is handed back', () => {
    const result = transition(
      task({ status: 'repair', author: 'claude-code' }),
      { type: 'repair_done' },
      claude,
    );
    expect(result).toEqual({ ok: true, changes: { status: 'review', round: 1 } });
  });
});

describe('review', () => {
  const inReview = (fields: Record<string, unknown> = {}) =>
    task({ status: 'review', author: 'claude-code', author_family: 'claude', ...fields });

  it('records the reviewer and their family', () => {
    expect(transition(inReview(), { type: 'take_review' }, gemini)).toEqual({
      ok: true,
      changes: { reviewer: 'antigravity', reviewer_family: 'gemini' },
    });
  });

  it('refuses the author as reviewer and a second reviewer', () => {
    expect(transition(inReview(), { type: 'take_review' }, claude).ok).toBe(false);
    expect(transition(inReview({ reviewer: 'codex' }), { type: 'take_review' }, gemini).ok).toBe(
      false,
    );
  });

  it('refuses a verdict before the review is taken or by someone else', () => {
    expect(transition(inReview(), { type: 'review', verdict: 'done' }, gemini).ok).toBe(false);
    const other: Actor = { kind: 'agent', id: 'codex', family: 'gpt' };
    expect(
      transition(inReview({ reviewer: 'antigravity' }), { type: 'review', verdict: 'done' }, other)
        .ok,
    ).toBe(false);
  });

  it('allows one repair round only', () => {
    const round1 = inReview({ reviewer: 'antigravity', round: 0 });
    const round2 = inReview({ reviewer: 'antigravity', round: 1 });
    expect(transition(round1, { type: 'review', verdict: 'repair' }, gemini)).toEqual({
      ok: true,
      changes: { status: 'repair' },
    });
    expect(transition(round2, { type: 'review', verdict: 'repair' }, gemini).ok).toBe(false);
  });

  it('blocks only in round 2 and only with the open finding', () => {
    const round1 = inReview({ reviewer: 'antigravity', round: 0 });
    const round2 = inReview({ reviewer: 'antigravity', round: 1 });
    expect(transition(round1, { type: 'review', verdict: 'blocked', reason: 'x' }, gemini).ok).toBe(
      false,
    );
    expect(
      transition(round2, { type: 'review', verdict: 'blocked', reason: '  ' }, gemini).ok,
    ).toBe(false);
    expect(
      transition(round2, { type: 'review', verdict: 'blocked', reason: ' finding 1 ' }, gemini),
    ).toEqual({
      ok: true,
      changes: { status: 'blocked', blocked_reason: 'finding 1' },
    });
  });
});

describe('owner steps', () => {
  it('release clears the author of a task in progress', () => {
    expect(
      transition(
        task({ status: 'in_progress', author: 'claude-code' }),
        { type: 'release' },
        owner,
      ),
    ).toEqual({
      ok: true,
      changes: { status: 'todo', author: null, author_family: null },
    });
  });

  it('release clears the reviewer of a task in review, keeping the status', () => {
    expect(
      transition(task({ status: 'review', reviewer: 'antigravity' }), { type: 'release' }, owner),
    ).toEqual({
      ok: true,
      changes: { reviewer: null, reviewer_family: null },
    });
  });

  it('block needs a reason; unblock clears it', () => {
    expect(transition(task(), { type: 'block', reason: ' ' }, owner).ok).toBe(false);
    expect(
      transition(
        task({ status: 'blocked', blocked_reason: 'x' }),
        { type: 'unblock', to: 'review' },
        owner,
      ),
    ).toEqual({
      ok: true,
      changes: { status: 'review', blocked_reason: null },
    });
  });

  it('merge needs a sha and keeps the status', () => {
    expect(transition(task({ status: 'done' }), { type: 'merge', sha: '' }, owner).ok).toBe(false);
    expect(transition(task({ status: 'done' }), { type: 'merge', sha: 'abc1234' }, owner)).toEqual({
      ok: true,
      changes: { merged: 'abc1234' },
    });
  });
});

describe('epics', () => {
  const allowedOnEpic = ['accept', 'block', 'unblock'];
  for (const { action, from, actor, fields } of expected) {
    const allowed = allowedOnEpic.includes(action.type);
    it(`${action.type} on an epic is ${allowed ? 'allowed' : 'refused'}`, () => {
      const epic = task({ ...fields, id: 'CA-E1', kind: 'epic', status: from[0] });
      const result = transition(epic, action, actor);
      expect(result.ok).toBe(allowed);
      if (!allowed)
        expect(result).toEqual({
          ok: false,
          reason: 'CA-E1 is an epic: work on its subtasks instead.',
        });
    });
  }
});

describe('set_status (owner, CA-44)', () => {
  const held = {
    author: 'claude-code',
    author_family: 'claude',
    reviewer: 'antigravity',
    reviewer_family: 'gemini',
  };

  it('back to todo frees the task, as release does', () => {
    expect(
      transition(task({ ...held, status: 'review' }), { type: 'set_status', to: 'todo' }, owner),
    ).toEqual({
      ok: true,
      changes: {
        status: 'todo',
        author: null,
        author_family: null,
        reviewer: null,
        reviewer_family: null,
      },
    });
  });

  it('keeps who holds the task for the other statuses, and clears a block reason', () => {
    expect(
      transition(task({ ...held, status: 'done' }), { type: 'set_status', to: 'repair' }, owner),
    ).toEqual({ ok: true, changes: { status: 'repair' } });
    expect(
      transition(
        task({ ...held, status: 'blocked', blocked_reason: 'waits for Q2' }),
        { type: 'set_status', to: 'review' },
        owner,
      ),
    ).toEqual({ ok: true, changes: { status: 'review', blocked_reason: null } });
  });

  it('needs an author for in_progress, review and repair', () => {
    for (const to of ['in_progress', 'review', 'repair'] as const) {
      expect(transition(task({ status: 'todo' }), { type: 'set_status', to }, owner)).toEqual({
        ok: false,
        reason: 'CA-01 has no author yet: assign it or let an agent take it first.',
      });
    }
    expect(transition(task({ status: 'todo' }), { type: 'set_status', to: 'done' }, owner).ok).toBe(
      true,
    );
  });

  it('refuses the current status, blocked and proposed, epics, and agents', () => {
    expect(transition(task(), { type: 'set_status', to: 'todo' }, owner)).toEqual({
      ok: false,
      reason: 'CA-01 is already todo.',
    });
    for (const to of ['blocked', 'proposed']) {
      const action = { type: 'set_status', to } as unknown as TaskAction;
      expect(transition(task(), action, owner).ok).toBe(false);
    }
    expect(transition(task({ kind: 'epic' }), { type: 'set_status', to: 'done' }, owner).ok).toBe(
      false,
    );
    expect(
      transition(
        task({ ...held, status: 'in_progress' }),
        { type: 'set_status', to: 'review' },
        claude,
      ).ok,
    ).toBe(false);
  });
});
