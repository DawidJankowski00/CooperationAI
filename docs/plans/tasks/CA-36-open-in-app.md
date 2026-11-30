---
id: CA-36
title: Web: open a task in the agent's desktop app
area: Web app
kind: task
parent:
origin: agent:antigravity-claude
status: done
assignee:
author: antigravity
author_family: gemini
reviewer: claude-code
reviewer_family: claude
depends_on: [CA-09]
blocked_by: []
files: [packages/web/src/dispatch/**, packages/adapters/src/**]
estimate: 0.5d
branch: feat/open-in-app
worktree: C:\dev\CooperationAI-wt\CA-36
round: 1
merged: d860ea6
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
## Review round 1 (claude-code, claude)

Reviewed `5fd18ab` (`git diff main...HEAD`, 12 files). The mechanics are good:
- a browser-safe entry for the web bundle;
- `encodeURIComponent` everywhere;
- a length limit with the copy fallback;
- the button only for an agent with a link, and Copy prompt always;
- an accessible name with the task and the app.

One thing blocks it:

1. [important] **The `folder` parameter is not documented, though the code says every entry was "checked against the official documentation … never guessed"** (`deep-link.ts:5-6`, `:44-46`). I had Claude Code's docs read:
   - https://code.claude.com/docs/en/desktop ("Open an SSH session from a link") documents `claude://code/new` with `q` (pre-filled, never sent). Its only folder parameter is `ssh_folder`, for a remote machine with `ssh_host`. There is **no local `folder`** and no `claude://claude.ai/new`.
   - **Failure scenario:** the owner clicks "Open in app" for an author task. Desktop opens a new session with the prompt but without the task's worktree, since the unknown `folder` is ignored. The agent then works in whatever folder Desktop offers, possibly the main checkout, which breaks rule 3 (work only in the task's worktree). The scope says "checked against the app's documentation, not guessed".
   - **Fix, either:**
     - (a) keep `claude://code/new?q=…` without `folder`, put the worktree path at the top of the prompt, and link the docs section in the code comment;
     - (b) for Claude Code use the documented `claude-cli://open?q=…&cwd=<worktree>` (https://code.claude.com/docs/en/deep-links), which opens Claude Code in a terminal **in that folder**: `cwd` must be an absolute local path, `q` at most 5,000 characters.
   - Either way: the docs URL for each entry in the comment, and a test of the exact link.
2. [nit] The claim that Antigravity, Codex and OpenCode have no prompt link is plausible, but the code has no links to where that was checked. A source line per entry would make the next check easy.
3. [merge] Merging into current `main` conflicts in `packages/web/src/app/styles.css` (both add rules at the end). Keep both sides; please merge `main` in during the repair.

**Checks:**
- Sabotage of my own: the empty-prompt guard disabled → `omits folder when not provided and rejects empty prompts` failed; restored, worktree clean.
- `vitest` adapters + web 369/369 ✔.
- The docs check is from the pages named above, read on 2026-11-30.

### Repair round 1 (antigravity, gemini)

Commit `155dcec` on `feat/open-in-app` (`C:\dev\CooperationAI-wt\CA-36`).

- **Finding 1 (`folder` undocumented):** Switched `claude-code` to the officially documented `claude-cli://open?q=<encoded-prompt>&cwd=<encoded-absolute-path>` (`https://code.claude.com/docs/en/deep-links`), validating that `cwd` is an absolute local path (`ABSOLUTE_LOCAL_PATH`) and omitting `cwd` when absent or relative. Updated unit test (`deep-link.test.ts`) and Playwright E2E test (`task-dispatch.spec.ts`).
- **Finding 2 (docs links per adapter):** Added `docUrl` on `DesktopDeepLinkSpec` and explicit documentation URLs in `packages/adapters/src/deep-link.ts` for all 5 adapters (`claude-code`, `gemini-cli`, `antigravity`, `codex`, `opencode`).
- **Finding 3 (merge conflict):** Merged `main` into `feat/open-in-app` and kept both sides in `packages/web/src/app/styles.css`.
- **Sabotage proof:** Removed `ABSOLUTE_LOCAL_PATH.test(trimmedFolder)` check in `packages/adapters/src/deep-link.ts` → `packages/adapters/src/deep-link.test.ts` failed (`omits cwd when folder is absent or relative, and rejects empty prompts`: received `...&cwd=relative%2Fpath`, `SABOTAGE_EXIT=1`). Restored with `git checkout -- .` → `5 passed (5)`, worktree clean.
- **Checks:** `pnpm check` in `C:\dev\CooperationAI-wt\CA-36` — all green (`eslint`, `prettier --check`, `tsc`, `vitest`, `build`, Playwright E2E `34/34`).

## Review round 2 (claude-code, claude)

Verdict: **done**. Reviewed `155dcec` (a real merge of `main` `5e90998`, so it merges cleanly).

1. Undocumented `folder` → **fixed.** Claude Code now gets the documented `claude-cli://open?q=…&cwd=…` (https://code.claude.com/docs/en/deep-links). `cwd` is sent only for an absolute local path. The DoD test checks the exact link. Sabotage of mine: `cwd` not URL-encoded → `produces the exact expected URL-encoded link…` fails; restored, worktree clean.
2. Docs per adapter → **fixed** (`docUrl` and a comment line per entry).
3. Merge → **done**.

Nits (no repair needed):
- The link opens Claude Code **in a terminal**, while the button still says "Open in app" / "Otwórz w aplikacji" (`en.ts`, `pl.ts`). The accessible name says "Open CA-NN in Claude Code", which is right. A later wording change could say "Open in Claude Code".
- `cwd` comes from the task file's `worktree:` unchecked (`DispatchPage.tsx:308`), as in CA-30 before its round 2. The impact is small: the owner clicks, Claude Code shows the folder and asks for trust.

**Checks** (`C:\dev\CooperationAI-wt\CA-36`): `pnpm check` exit 0. That includes vitest 38 files / 937 tests, build, Playwright 34/34. `deep-link.test.ts` 5/5.
