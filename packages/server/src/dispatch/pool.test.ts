import { describe, expect, it } from 'vitest';
import { autoDispatchPool } from './auto-dispatcher.js';

describe('auto-dispatch pool (CA-31 with CA-40)', () => {
  it('keeps only agents whose headless command the docs confirm, with families, and says why not', () => {
    const { pool, skipped } = autoDispatchPool([
      'claude-code',
      'Codex',
      'antigravity',
      'opencode',
      'nope',
    ]);
    expect(pool).toEqual([
      { agentId: 'claude-code', family: 'claude' },
      { agentId: 'codex', family: 'gpt' },
    ]);
    expect(skipped.map((s) => s.agentId)).toEqual(['antigravity', 'opencode', 'nope']);
    expect(skipped[0]?.reason).toMatch(/its documentation/);
    expect(skipped[2]?.reason).toBe('it has no headless CLI command');
  });
});
