import type { AgentCard, ProjectState } from '@cooperationai/core';

export type AttentionKind = 'question' | 'merge' | 'blocked' | 'proposed' | 'stale';

/** Something that waits for the owner. `key` stays the same while the situation lasts. */
export interface Attention {
  key: string;
  kind: AttentionKind;
  title: string;
  message: string;
}

/**
 * What needs the owner now (main plan §13): an open question, a task accepted and waiting for the
 * merge, a blocked or proposed task, and an agent whose claim went stale. Same rules as the
 * "Your move" list of the progress page, plus the stale agents.
 */
export function collectAttention(state: ProjectState, agents: readonly AgentCard[]): Attention[] {
  const items: Attention[] = [];
  for (const q of state.questions) {
    if (q.answered) continue;
    items.push({
      key: `question:${q.id}`,
      kind: 'question',
      title: `Answer ${q.id}`,
      message: q.text.replace(/\*\*/g, '').trim(),
    });
  }
  for (const { task } of state.tasks) {
    const s = state.graph.state(task.id);
    if (s === 'done') {
      items.push({
        key: `merge:${task.id}`,
        kind: 'merge',
        title: `Merge ${task.id}`,
        message: task.title,
      });
    } else if (s === 'blocked') {
      items.push({
        key: `blocked:${task.id}`,
        kind: 'blocked',
        title: `Decide ${task.id}`,
        message: task.blocked_reason ?? task.title,
      });
    } else if (task.status === 'proposed') {
      items.push({
        key: `proposed:${task.id}`,
        kind: 'proposed',
        title: `Accept or reject ${task.id}`,
        message: task.title,
      });
    }
  }
  for (const agent of agents) {
    if (agent.liveness !== 'stale' || agent.work.length === 0) continue;
    const work = agent.work.map((w) => `${w.taskId} (${w.title})`).join(', ');
    items.push({
      key: `stale:${agent.agentId}:${agent.work.map((w) => w.taskId).join(',')}`,
      kind: 'stale',
      title: `${agent.agentId} looks stuck`,
      message: `No sign of life for 30 minutes while holding ${work}. Release the claim if it is gone.`,
    });
  }
  return items;
}
