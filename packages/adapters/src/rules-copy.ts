import { NEVER_BREAK, RULES_VERSION } from '@cooperationai/core';

const MARKER = '<!-- Managed by CooperationAI';

/**
 * Antigravity's `.agents/rules/coop.md`: the short rules as an always-on rule (Antigravity drops a
 * rules file without a valid `trigger`), pointing to the whole workflow in the rules file.
 */
export function renderRulesCopy(rulesPath: string): string {
  const rules = NEVER_BREAK.map((r, i) => `${i + 1}. ${r}`).join('\n');
  return `---
trigger: always_on
description: CooperationAI — how agents work together in this project (short copy of ${rulesPath})
---
${MARKER}; rules version ${RULES_VERSION}. Do not edit: it is rewritten from ${rulesPath}. -->

# CooperationAI

Read \`${rulesPath}\` first: it holds the whole workflow (tasks, statuses, review, logs). It has ${NEVER_BREAK.length} rules that must never be broken:

${rules}
`;
}

/** Whether a rules copy was written by CooperationAI (so it may be rewritten). */
export const isOurRulesCopy = (text: string) => text.includes(MARKER);
