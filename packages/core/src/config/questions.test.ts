import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { openQuestionIds, parseOwnerQuestions } from './questions.js';

const PLAN_SAMPLE = [
  '# Project plan',
  '',
  '## 15. Other section',
  '',
  '1. Q99 — not in the questions section',
  '',
  '## 16. Open questions (owner)',
  '',
  'An answer goes in an indented `Answer: …` line under the question.',
  '',
  '1. **Q1 — default trusted skill sources.** Recommendation: own + anthropics.',
  '   Answer: Approved as recommended.',
  '2. **Q2 — private install.** Recommendation: local clone.',
  '3. **Q3 — GitHub Actions.** Recommendation: PR workflow.',
  '   Answer:   ',
  '4. **Q4 — managed block.** Recommendation: append.',
  '\tanswer: Append and mention in report.',
  '',
  '## 17. Risks',
  '',
  '1. Q100 — after the questions section',
  '',
].join('\n');

describe('parseOwnerQuestions', () => {
  it('extracts questions only from the Questions section and reads indented Answer lines', () => {
    const questions = parseOwnerQuestions(PLAN_SAMPLE);
    expect(questions).toEqual([
      {
        id: 'Q1',
        text: '**Q1 — default trusted skill sources.** Recommendation: own + anthropics.',
        answer: 'Approved as recommended.',
        answered: true,
        line: 11,
      },
      {
        id: 'Q2',
        text: '**Q2 — private install.** Recommendation: local clone.',
        answer: null,
        answered: false,
        line: 13,
      },
      {
        id: 'Q3',
        text: '**Q3 — GitHub Actions.** Recommendation: PR workflow.',
        answer: null,
        answered: false,
        line: 14,
      },
      {
        id: 'Q4',
        text: '**Q4 — managed block.** Recommendation: append.',
        answer: 'Append and mention in report.',
        answered: true,
        line: 16,
      },
    ]);
    expect(openQuestionIds(questions)).toEqual(new Set(['Q2', 'Q3']));
  });

  it('ignores non-indented Answer lines', () => {
    const md = ['## Questions', '- Q1: Which port?', 'Answer: not indented'].join('\n');
    const questions = parseOwnerQuestions(md);
    expect(questions[0]?.answered).toBe(false);
    expect(questions[0]?.answer).toBeNull();
  });

  it('parses bulleted standalone snippets without headings', () => {
    const md = ['- Q1: First?', '  Answer: Yes', '- Q2: Second?'].join('\n');
    const questions = parseOwnerQuestions(md);
    expect(questions.map((q) => [q.id, q.answered, q.answer])).toEqual([
      ['Q1', true, 'Yes'],
      ['Q2', false, null],
    ]);
  });

  it('parses the repository main plan §16 questions', () => {
    const planPath = join(import.meta.dirname, '../../../..', 'docs/plans/00-main-plan.md');
    const questions = parseOwnerQuestions(readFileSync(planPath, 'utf8'));
    expect(questions.map((q) => q.id)).toEqual(['Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6']);
  });

  it('skips fenced code blocks and uses the last matching Questions section', () => {
    const md = [
      '# Plan',
      '',
      '```md',
      '## Questions',
      '1. Q9 — inside a code fence',
      '```',
      '',
      '## 16. Open questions',
      '1. **Q1 — real question.**',
      '   Answer: Real answer.',
      '',
      '```md',
      '## Questions',
      '1. Q10 — trailing fenced example',
      '```',
    ].join('\n');
    const questions = parseOwnerQuestions(md);
    expect(questions.map((q) => [q.id, q.answered, q.answer])).toEqual([
      ['Q1', true, 'Real answer.'],
    ]);
  });

  it('does not attach an indented Answer after an unrelated non-indented paragraph', () => {
    const md = [
      '## Questions',
      '1. **Q1 — first.**',
      '',
      'Some unrelated paragraph.',
      '',
      '    Answer: should not attach to Q1',
    ].join('\n');
    const questions = parseOwnerQuestions(md);
    expect(questions[0]?.answered).toBe(false);
    expect(questions[0]?.answer).toBeNull();
  });
});
