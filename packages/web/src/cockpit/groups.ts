import type { DispatchTask } from '../api/contract.js';

export interface CockpitGroups {
  /** Waiting for the owner: to merge, blocked, proposed. */
  owner: DispatchTask[];
  /** Being written, reviewed or repaired. */
  work: DispatchTask[];
  /** Everything else that is open, in the order it can be done; ready ones first. */
  next: DispatchTask[];
}

const OWNER_ORDER = ['done', 'blocked', 'proposed'];
const WORK = ['in_progress', 'review', 'repair'];

/** Sorts open tasks into the cockpit's lists. Merged tasks and accepted epics are left out. */
export function cockpitGroups(
  tasks: readonly DispatchTask[],
  queue: readonly (readonly string[])[],
): CockpitGroups {
  const place = new Map(queue.flat().map((id, i) => [id, i]));
  const byQueue = (a: DispatchTask, b: DispatchTask) =>
    Number(b.state === 'ready') - Number(a.state === 'ready') ||
    (place.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (place.get(b.id) ?? Number.MAX_SAFE_INTEGER) ||
    a.id.localeCompare(b.id, 'en', { numeric: true });
  const open = tasks.filter((t) => !t.merged && (t.kind !== 'epic' || t.status !== 'todo'));
  return {
    owner: open
      .filter((t) => OWNER_ORDER.includes(t.status))
      .sort(
        (a, b) => OWNER_ORDER.indexOf(a.status) - OWNER_ORDER.indexOf(b.status) || byQueue(a, b),
      ),
    work: open.filter((t) => WORK.includes(t.status)).sort(byQueue),
    next: open.filter((t) => t.status === 'todo').sort(byQueue),
  };
}
