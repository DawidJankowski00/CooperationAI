import { describe, expect, it } from 'vitest';
import { buildAdapterPrompt, checkAssignmentRules, DISPATCH_ADAPTERS } from './prompts.js';

describe('prompt snapshots per adapter (DoD)', () => {
  for (const adapter of DISPATCH_ADAPTERS) {
    it(`matches EN and PL author/reviewer/repair prompts for ${adapter.id}`, () => {
      const ctx = {
        agent: adapter.id,
        family: adapter.defaultFamily,
        taskId: 'CA-09',
        taskTitle: 'Task page and Dispatch',
        projectRoot: 'C:\\dev\\CooperationAI',
        worktree: 'C:\\dev\\CooperationAI-wt\\CA-09',
      };
      const bundle = {
        author_en: buildAdapterPrompt('author', 'en', ctx),
        reviewer_en: buildAdapterPrompt('reviewer', 'en', ctx),
        repair_en: buildAdapterPrompt('repair', 'en', ctx),
        author_pl: buildAdapterPrompt('author', 'pl', ctx),
        reviewer_pl: buildAdapterPrompt('reviewer', 'pl', ctx),
        repair_pl: buildAdapterPrompt('repair', 'pl', ctx),
      };
      expect(bundle).toMatchSnapshot();
    });
  }
});

describe('checkAssignmentRules', () => {
  it('flags a family conflict when reviewer family equals author family', () => {
    const check = checkAssignmentRules(
      { id: 'CA-03', author: 'claude-code', author_family: 'claude', files: ['src/a/**'] },
      'reviewer',
      'claude',
      [],
    );
    expect(check.familyConflict).toEqual({ authorFamily: 'claude', reviewerFamily: 'claude' });
  });

  it('allows a different reviewer family and detects file overlaps for authors', () => {
    const okReview = checkAssignmentRules(
      { id: 'CA-03', author: 'claude-code', author_family: 'claude', files: ['src/a/**'] },
      'reviewer',
      'gemini',
      [],
    );
    expect(okReview.familyConflict).toBeNull();

    const overlap = checkAssignmentRules(
      { id: 'CA-08', author: null, author_family: null, files: ['packages/web/src/shared/**'] },
      'author',
      'gpt',
      [{ id: 'CA-09', files: ['packages/web/src/shared/**'] }],
    );
    expect(overlap.fileOverlaps).toEqual([
      { otherId: 'CA-09', pairs: [['packages/web/src/shared/**', 'packages/web/src/shared/**']] },
    ]);
  });
});
