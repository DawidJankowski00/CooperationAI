import { describe, expect, it } from 'vitest';
import type { DispatchTask } from '../api/contract.js';
import { cockpitGroups } from './groups.js';

const task = (id: string, status: string, state: string = status, extra: object = {}) =>
  ({ id, status, state, kind: 'task', merged: null, ...extra }) as unknown as DispatchTask;
const ids = (tasks: DispatchTask[]) => tasks.map((t) => t.id);

describe('cockpitGroups (CA-48)', () => {
  it('sorts every open task into one list; merged tasks and accepted epics are left out', () => {
    const groups = cockpitGroups(
      [
        task('CA-01', 'done', 'merged', { merged: 'abc' }),
        task('CA-02', 'proposed'),
        task('CA-03', 'blocked'),
        task('CA-04', 'done'),
        task('CA-05', 'review'),
        task('CA-06', 'in_progress'),
        task('CA-07', 'repair'),
        task('CA-08', 'todo', 'ready'),
        task('CA-E1', 'todo', 'waiting', { kind: 'epic' }),
      ],
      [],
    );
    expect(ids(groups.owner)).toEqual(['CA-04', 'CA-03', 'CA-02']);
    expect(ids(groups.work)).toEqual(['CA-05', 'CA-06', 'CA-07']);
    expect(ids(groups.next)).toEqual(['CA-08']);
  });

  it('puts what can start now first, then the order of the queue, then the id', () => {
    const groups = cockpitGroups(
      [
        task('CA-10', 'todo', 'waiting'),
        task('CA-9', 'todo', 'waiting'),
        task('CA-3', 'todo', 'waiting'),
        task('CA-4', 'todo', 'ready'),
        task('CA-2', 'todo', 'waiting'),
      ],
      // CA-3 waits for an answer from the owner, so it is in the same step but cannot start.
      [[], ['CA-3', 'CA-4'], ['CA-2']],
    );
    expect(ids(groups.next)).toEqual(['CA-4', 'CA-3', 'CA-2', 'CA-9', 'CA-10']);
  });
});
