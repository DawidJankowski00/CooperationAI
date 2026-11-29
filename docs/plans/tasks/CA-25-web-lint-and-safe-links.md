---
id: CA-25
title: "Web: UI-text rule inside conditions, safe repository link"
area: Web app
kind: task
parent:
origin: agent:claude-code
status: todo
assignee:
author:
author_family:
reviewer:
reviewer_family:
depends_on: [CA-06]
blocked_by: []
files: [packages/web/lint/**, packages/web/src/about/**]
estimate: 0.5d
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# CA-25 — Web: UI-text rule inside conditions, safe repository link

Plan: [00-main-plan.md](../00-main-plan.md) §5, §12. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

The two non-blocking findings of Gemini's review of CA-06, which were meant to go into CA-07 (CA-07 was then written by another agent).

## Scope

- [ ] `coop/no-literal-ui-text` also checks string and template literals inside `?:` and `&&` / `||` in JSX children and text attributes (`{loading ? 'Loading' : t('x')}`, `{error && 'Failed'}`)
- [ ] The About page links the repository only when its URL is `https://` (or `http://`); any other scheme is shown as text, never as a link
- [ ] RuleTester cases for the new expressions, a Playwright or unit test for a `javascript:` / `git@` URL
- [ ] Existing views still pass the rule (or are fixed)

## Definition of done (besides the common one)

- Sabotage: removing each new check makes its test fail

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
