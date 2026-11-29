import { describe, expect, it } from 'vitest';
import { rolePrompt, type PromptContext } from './prompts.js';
import {
  managedBlock,
  MANAGED_END,
  MANAGED_START,
  NEVER_BREAK,
  renderRulesFile,
  rulesFileVersion,
  RULES_VERSION,
  stubFile,
  upsertManagedBlock,
} from './rules.js';

const ctx = { name: 'Demo', prefix: 'DM', tasksDir: '.coop/tasks', planFile: '.coop/plan.md' };

describe('the rules file', () => {
  const text = renderRulesFile(ctx);

  it('carries its version and the numbered rules agents confirm', () => {
    expect(rulesFileVersion(text)).toBe(RULES_VERSION);
    const rules = text.split('## Rules that must never be broken')[1]?.split('\n## ')[0] ?? '';
    expect(rules.match(/^\d+\. /gm)).toHaveLength(NEVER_BREAK.length);
    expect(NEVER_BREAK.length).toBe(7);
  });

  it('covers roles, statuses, the review rule, sizing, logs and untrusted content (§9.3)', () => {
    for (const part of [
      '## As the author',
      '## As the reviewer',
      '## Repairing',
      '`proposed` → `todo` → `in_progress` → `review` → `done`',
      'another model family',
      '**0.5–1.5 days**',
      '3–7 sub-points',
      'One repair round only',
      '`untrustedContent`',
      '`.coop/tasks/` (`DM-07-short-name.md`)',
      '`.coop/plan.md`',
    ]) {
      expect(text).toContain(part);
    }
  });

  it("points to the project's own rules only when there are some", () => {
    expect(text).not.toContain("The project's own rules");
    expect(renderRulesFile({ ...ctx, projectRules: 'AGENTS.md' })).toContain(
      "The project's own rules are in `AGENTS.md`",
    );
  });

  it('a file without the version line is not ours', () => {
    expect(rulesFileVersion('# My own agents file\n')).toBeNull();
  });
});

describe('managed blocks in the owner’s files', () => {
  const block = managedBlock('CLAUDE.md', '.coop/AGENTS.md');

  it('Claude Code and Gemini CLI import the rules, the others are told to read them', () => {
    expect(block).toBe(
      `${MANAGED_START}\nCooperationAI — how agents work together on this project (tasks, reviews, rules):\n@.coop/AGENTS.md\n${MANAGED_END}`,
    );
    expect(managedBlock('GEMINI.md', 'C:/dev/x/.coop/AGENTS.md')).toContain(
      '@C:/dev/x/.coop/AGENTS.md',
    );
    expect(managedBlock('AGENTS.md', '.coop/AGENTS.md')).toContain(
      'Before anything else, read `.coop/AGENTS.md`',
    );
    expect(stubFile('AGENTS.md', '.coop/AGENTS.md')).toBe(
      `# AGENTS.md\n\n${managedBlock('AGENTS.md', '.coop/AGENTS.md')}\n`,
    );
  });

  it('appends the block and leaves every byte of the owner’s text as it was (DoD)', () => {
    const own = '# My rules\r\n\r\nKeep  this   spacing.\r\nNo newline at the end';
    const { text, changed } = upsertManagedBlock(own, block);
    expect(changed).toBe(true);
    expect(text.startsWith(own)).toBe(true);
    expect(text.slice(own.length)).toBe(`\r\n\r\n${block.split('\n').join('\r\n')}\r\n`);
  });

  it('updates an outdated block in place, keeping text before and after it', () => {
    const own = `Before.\n\n${MANAGED_START}\nold pointer\n${MANAGED_END}\n\nAfter, written later by the owner.\n`;
    const { text, changed } = upsertManagedBlock(own, block);
    expect(changed).toBe(true);
    expect(text).toBe(`Before.\n\n${block}\n\nAfter, written later by the owner.\n`);
  });

  it('changes nothing when the block is current (a second connect)', () => {
    const once = upsertManagedBlock('# Mine\n', block).text;
    expect(upsertManagedBlock(once, block)).toEqual({ text: once, changed: false });
  });
});

describe('role prompts', () => {
  const p: PromptContext = {
    agent: 'antigravity',
    family: 'gemini',
    taskId: 'CA-07',
    taskTitle: 'Progress view',
    projectRoot: 'C:/dev/demo',
    worktree: 'C:/dev/demo-wt/CA-07',
  };

  it('author, reviewer and repair prompts name the task, the tools and the rules count', () => {
    const author = rolePrompt('author', 'en', p);
    expect(author).toContain('**antigravity** (model family **gemini**)');
    expect(author).toContain('`coop_take_task CA-07`');
    expect(author).toContain('read `C:/dev/demo/.coop/AGENTS.md` completely');
    expect(author).toContain(`(there are ${NEVER_BREAK.length})`);
    expect(rolePrompt('reviewer', 'en', p)).toContain(
      '`coop_take_review CA-07` (refused if your family wrote it)',
    );
    expect(rolePrompt('reviewer', 'en', p)).toContain('(`C:/dev/demo-wt/CA-07`)');
    expect(rolePrompt('repair', 'en', p)).toContain('`coop_repair_done`');
  });

  it('exist in Polish with the same facts', () => {
    const pl = rolePrompt('author', 'pl', p);
    expect(pl).toContain('Pracujesz jako **antigravity** (rodzina modeli **gemini**)');
    expect(pl).toContain('`coop_take_task CA-07`');
    expect(pl).toContain(`(jest ich ${NEVER_BREAK.length})`);
    expect(rolePrompt('repair', 'pl', p)).toContain('Jest tylko jedna runda poprawek.');
  });

  it('writes the rules path with forward slashes even when projectRoot has backslashes', () => {
    const win = { ...p, projectRoot: 'C:\\dev\\demo' };
    expect(rolePrompt('author', 'en', win)).toContain('`C:/dev/demo/.coop/AGENTS.md`');
    expect(rolePrompt('author', 'pl', win)).toContain('`C:/dev/demo/.coop/AGENTS.md`');
  });
});
