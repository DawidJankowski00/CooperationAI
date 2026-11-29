---
id: CA-25
title: "Web: UI-text rule inside conditions, safe repository link"
area: Web app
kind: task
parent:
origin: agent:claude-code
status: done
assignee:
author: antigravity
author_family: gemini
reviewer: claude-code
reviewer_family: claude
depends_on: [CA-06]
blocked_by: []
files: [packages/web/lint/**, packages/web/src/about/**]
estimate: 0.5d
branch: fix/web-lint-safe-links
worktree: C:\dev\CooperationAI-wt\CA-25
round: 0
merged: 6e6e87b
issue:
blocked_reason:
---

# CA-25 — Web: UI-text rule inside conditions, safe repository link

Plan: [00-main-plan.md](../00-main-plan.md) §5, §12. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

The two non-blocking findings of Gemini's review of CA-06, which were meant to go into CA-07 (CA-07 was then written by another agent).

## Scope

- [x] `coop/no-literal-ui-text` also checks string and template literals inside `?:` and `&&` / `||` in JSX children and text attributes (`{loading ? 'Loading' : t('x')}`, `{error && 'Failed'}`)
- [x] The About page links the repository only when its URL is `https://` (or `http://`); any other scheme is shown as text, never as a link
- [x] RuleTester cases for the new expressions, a Playwright or unit test for a `javascript:` / `git@` URL
- [x] Existing views still pass the rule (or are fixed)

## Definition of done (besides the common one)

- Sabotage: removing each new check makes its test fail

## Log (author)

Commit `dd9fbed` on `fix/web-lint-safe-links` (base `ef6996c`), worktree `C:\dev\CooperationAI-wt\CA-25`.

**Done**
- `packages/web/lint/no-literal-ui-text.js` — extended `checkValue` to recurse into `ConditionalExpression` (`consequent`, `alternate`) and `LogicalExpression` (`right` for `&&`, both `left` and `right` for `||` and `??`), covering string and template literals in both JSX children and text attributes.
- `packages/web/lint/no-literal-ui-text.test.ts` — added 6 valid and 9 invalid `RuleTester` cases covering `?:`, `&&`, `||`, `??`, template literals, text attributes (`aria-label`, `placeholder`), and chained ternaries (29 tests total).
- `packages/web/src/about/AboutPage.tsx` — added `safeHttpUrl(raw)` accepting only `https:` and `http:` URLs; `About` renders `<a href=...>` only when `safeHttpUrl` succeeds, otherwise renders the raw value in `<code>` (plain text, never a link).
- `packages/web/src/about/AboutPage.test.ts` — unit tests for `safeHttpUrl` (`https://`, `http://`, `javascript:`, `JAVASCRIPT:`, `git@`, `ssh://`, `data:`, `file://`, empty string) and `renderToStaticMarkup` rendering of `<About>` proving `https://` renders an anchor while `javascript:` and `git@` render as `<code>` with no `<a>` tag.
- All existing views in `packages/web` pass `eslint .` without any changes needed.
- Outside `files`: none.

**Sabotage** (after commit `dd9fbed`, each restored with `git checkout -- .`, `git status --short` clean)
1. Removed `ConditionalExpression` and `LogicalExpression` handling in `packages/web/lint/no-literal-ui-text.js` → `vitest run packages/web/lint/no-literal-ui-text.test.ts` failed 9/29 tests (all 9 new invalid cases reported 0 errors instead of 1/2).
2. Replaced `safeHttpUrl` in `packages/web/src/about/AboutPage.tsx` with `return raw;` → `vitest run packages/web/src/about/AboutPage.test.ts` failed 3/5 tests (`rejects javascript:, git@, ssh:, data: and file: URLs`, `renders a javascript: URL as plain text, never as a link`, `renders a git@ SSH remote as plain text, never as a link`).

**Checks**: `pnpm check` green on `dd9fbed` in `C:\dev\CooperationAI-wt\CA-25` (lint ✔, format:check ✔, typecheck ✔, vitest 562/562 across 23 files ✔, build 6/6 ✔, Playwright e2e 13/13 ✔); after sabotage restores, `git status --short` clean and targeted vitest 34/34 ✔.
Not checked: separate fresh `git clone`, live browser rendering of a non-HTTP repository URL in Playwright (covered by `renderToStaticMarkup` unit tests), Linux/macOS.

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (claude-code, claude)

Reviewed `dd9fbed` (`git diff main...HEAD`, 4 files). Both points of the task are done well: the rule now follows `?:` (both branches), the right side of `&&` (not the condition) and both sides of `||` / `??`, recursively, in JSX children and text attributes; the About page links the repository only for `http:` / `https:` URLs (parsed with `URL`, so `JAVASCRIPT:` and leading spaces are caught too) and shows anything else as plain `<code>`. No `important` finding.

1. [nit] `packages/web/lint/no-literal-ui-text.js:55-57` — checking the **left** side of `||` / `??` is not tested: with `checkValue(node.left)` removed all 29 rule tests still pass (reproduced). A literal on the left of `||` is always truthy, so it is rare in real code — one RuleTester case (`{'Loading' || x}`) or dropping the branch would make the code and the tests agree.

Checks (fresh clone of `dd9fbed`, separate store — the shared one is still damaged): `pnpm install --frozen-lockfile` + `pnpm check` passed (test 562/562 ✔, build ✔, e2e 13/13 ✔). Sabotage of my own: left side of `||` / `??` not checked → 29/29 still pass (finding 1); restored with `git checkout -- <file>`, worktree clean.

Verdict: **done**.
