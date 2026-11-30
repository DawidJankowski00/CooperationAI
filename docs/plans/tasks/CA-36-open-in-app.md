---
id: CA-36
title: Web: open a task in the agent's desktop app
area: Web app
kind: task
parent:
origin: agent:antigravity-claude
status: review
assignee:
author: antigravity
author_family: gemini
reviewer:
reviewer_family:
depends_on: [CA-09]
blocked_by: []
files: [packages/web/src/dispatch/**, packages/adapters/src/**]
estimate: 0.5d
branch: feat/open-in-app
worktree: C:\dev\CooperationAI-wt\CA-36
round: 0
merged:
issue:
blocked_reason:
---

# CA-36 — Web: open a task in the agent's desktop app

Plan: [00-main-plan.md](../00-main-plan.md) §13 (desktop apps stay prompt-based). Common definition of done: [README](README.md#common-definition-of-done-every-task). Split from CA-33, whose `files` do not cover the web app.

## Goal

On Dispatch, an agent whose desktop app supports a link gets an "Open in app" button; for the others the existing "Copy prompt" stays the way.

## Scope

- [x] Each adapter says whether its desktop app has a link scheme and how to build the link for a prompt (checked against the app's documentation, not guessed)
- [x] Dispatch shows "Open in app" only for those agents, "Copy prompt" for all
- [x] The prompt in the link is URL-encoded and its length is limited (longer prompts fall back to copy)
- [x] PL and EN texts, accessible names

## Definition of done (besides the common one)

- Checked by the owner with at least one installed desktop app; result in the log
- Test: a prompt with spaces, quotes and non-ASCII letters produces the exact expected link

## Log (author)

Commit `5fd18ab` on `feat/open-in-app` (base `5710944`), worktree `C:\dev\CooperationAI-wt\CA-36`.

### What was done
- **Adapter deep-link registry (`packages/adapters/src/deep-link.ts`, `browser.ts`, `package.json`)**:
  - Checked all 5 adapters against official documentation on 2026-11-30 (no guessing):
    - `claude-code`: Claude Desktop documents `claude://code/new?q=<encoded-prompt>&folder=<encoded-folder>` (pre-fills input without auto-sending).
    - `gemini-cli`: `null` (CLI only, no desktop app URL scheme).
    - `antigravity`: `null` (only `antigravity://auth` OAuth callback is documented, no prompt deep link).
    - `codex`: `null` (no officially documented prompt deep-link scheme).
    - `opencode`: `null` (OpenCode 2 removed native `opencode://new-session` prompt handling).
  - Implemented `buildDesktopDeepLink` with `encodeURIComponent`, `MAX_DEEP_LINK_LENGTH = 4000` (returns `{ ok: false, reason: 'too_long', maxLength }` to fall back to Copy prompt), and browser-safe `@cooperationai/adapters/browser` export.
- **Dispatch UI (`packages/web/src/dispatch/DispatchPage.tsx`, `i18n/{en,pl}.ts`, `styles.css`)**:
  - Shows an `Open in app` (`Otwórz w aplikacji`) link with accessible name (`Open {id} in {app}` / `Otwórz {id} w {app}`) only when `buildDesktopDeepLink` succeeds; shows a fallback hint when `reason === 'too_long'`; always keeps `Copy prompt`.
- **Tests**:
  - `packages/adapters/src/deep-link.test.ts` (5 tests, including DoD exact URL encoding for spaces, quotes, ampersands, and Polish non-ASCII characters).
  - `packages/web/e2e/task-dispatch.spec.ts`: verifies `Open in app` appears for `Claude Code` with `claude://code/new?q=...&folder=...`, disappears for `Gemini CLI` and `Antigravity` while `Copy prompt` remains, and updates in Polish.

### Sabotage proofs
- In `packages/adapters/src/deep-link.ts`: removed `encodeURIComponent(prompt)` and disabled `url.length > limit` → `pnpm exec vitest run packages/adapters/src/deep-link.test.ts` failed 3/5 tests (DoD encoding test, space encoding test, and `too_long` length-limit test; exit code `1`). Restored with `git checkout -- .` → `5 passed (5)`, `git status --short` clean.

### Local checks
- `pnpm check` (`eslint`, `prettier --check`, `tsc`, `vitest`, `build`, Playwright E2E 31/31) — all green.
- **Not checked**: real desktop app launch on Windows (`claude://code/new?...`) — requires the owner to click "Open in app" with Claude Desktop installed and confirm the result.

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->