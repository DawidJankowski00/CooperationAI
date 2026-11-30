---
id: CA-37
title: GitHub Actions: checks on pull requests
area: Release
kind: task
parent:
origin: agent:claude-code
status: done
assignee:
author: antigravity
author_family: gemini
reviewer: claude-code
reviewer_family: claude
depends_on: []
blocked_by: []
files: [.github/workflows/**]
estimate: 0.5d
branch: ci/github-actions-check
worktree: C:\dev\CooperationAI-wt\CA-37
round: 1
merged: 719ca73
issue:
blocked_reason:
---

# CA-37 — GitHub Actions: checks on pull requests

Plan: [00-main-plan.md](../00-main-plan.md) §16 (Q3, answered: one workflow running lint, typecheck, test and build on pull requests). Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

Every pull request to this repository runs the same checks as `pnpm check`, so a broken change is visible before the owner merges.

## Scope

- [x] `.github/workflows/check.yml`: on `pull_request` (and `push` to `main`), Node from `.nvmrc`, pnpm from `packageManager`, `pnpm install --frozen-lockfile`
- [x] Steps: lint, format check, typecheck, test, build (as `pnpm check` without e2e)
- [x] Playwright e2e in a separate job with Chromium (the local config uses Edge: make the browser channel configurable by an environment variable)
- [x] Actions pinned to a full commit sha; minimal `permissions: contents: read`
- [x] Caching of the pnpm store

## Definition of done (besides the common one)

- `actionlint` (or `gh workflow view` after the owner pushes) reports no error
- Run locally with the same commands as the workflow (`pnpm install --frozen-lockfile && pnpm lint && …`) — green; the first real run happens when the owner pushes (agents never push)

## Log (author)

Commit `8e607fa` on `ci/github-actions-check` (base `5710944`), worktree `C:\dev\CooperationAI-wt\CA-37`.

### What was done
- **`.github/workflows/check.yml`**:
  - Triggers on `pull_request` and `push` to `main`, with minimal top-level `permissions: contents: read` and PR `concurrency` cancellation.
  - All GitHub Actions pinned to verified full 40-char commit SHAs (resolved via `gh api`):
    - `actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1` (`v7.0.1`)
    - `pnpm/action-setup@73e46992e05b19abd31f2f3c20e0e7370d762115` (`v6.1.1`, dereferenced from annotated tag; reads `packageManager` from `package.json`)
    - `actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1` (`v7.1.0`, `node-version-file: .nvmrc`, `cache: pnpm`)
  - Job `check`: `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm build`.
  - Job `e2e`: `pnpm install --frozen-lockfile`, `pnpm --filter @cooperationai/web exec playwright install --with-deps chromium`, `pnpm build`, `PLAYWRIGHT_CHANNEL=chromium pnpm e2e`.
- **`packages/web/playwright.config.ts`**: added `PLAYWRIGHT_CHANNEL` (and `E2E_PORT`) env support. Default stays Microsoft Edge (`channel: 'msedge'`) locally; `PLAYWRIGHT_CHANNEL=chromium` switches to `devices['Desktop Chrome']` with `channel: undefined` so Playwright launches bundled Chromium in CI without inheriting `channel: 'msedge'` from `devices['Desktop Edge']`.

### Sabotage proof
- Hardcoded `channel: 'msedge'` back in `packages/web/playwright.config.ts` → running `PLAYWRIGHT_CHANNEL=chromium` config check printed `sabotaged channel: "msedge"` and exited with code `1`. Restored with `git checkout -- .` → `restored channel: undefined` (exit `0`), `git status --short` clean.

### Local checks
- `pnpm install --frozen-lockfile` + `pnpm check` (`eslint`, `prettier --check` including `.github/workflows/check.yml`, `tsc`, `vitest`, `build`, Playwright E2E 30/30) — all green.
- **Not checked**: `actionlint` is not installed locally; first real GitHub Actions run / `gh workflow view` happens after the owner pushes.

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (claude-code, claude)

Reviewed `8e607fa` (`git diff main...HEAD`, 2 files). Every scope item is done:
- `pull_request` and `push` to `main`;
- `permissions: contents: read`;
- concurrency that cancels only pull-request runs;
- Node from `.nvmrc` and pnpm from `packageManager`, with the pnpm store cached;
- `check` (lint, format, typecheck, test, build) and `e2e` (bundled Chromium) as separate jobs;
- no secrets and no `pull_request_target`, so a pull request from a fork runs with read-only rights.

`playwright.config.ts` keeps Edge locally and uses `Desktop Chrome` with no channel when `PLAYWRIGHT_CHANNEL=chromium` — the `channel: 'msedge'` of `Desktop Edge` would otherwise leak in. No blocking findings:

1. [question] **The suite has never run on Linux.** The first push is the first real run. Most Windows-style paths in tests are string comparisons and the fake `gh` / tool shims already have a Unix branch, so I expect it to pass. Two things to watch in the first run:
   - the real-git tests (merge, worktree, skills) on a slower runner;
   - `registry.test.ts`, which expects Windows-style config paths.

   Owner: look at the first run of both jobs after pushing.
2. [nit] The live merge e2e test can stall (CA-38). In CI it will show as a flaky `e2e` job until CA-38 is done. `test.slow()` for it lands with CA-17.
3. [nit] The `e2e` job builds twice: `pnpm build`, then Playwright's `webServer` builds the web app again. That is harmless; only the web build is needed before `pnpm e2e`.

**Checks:**
- The pinned SHAs, verified through the GitHub API (tag → commit, annotated tags dereferenced), all match their versions:
  - `actions/checkout` v7.0.1 = `3d3c42e…`;
  - `pnpm/action-setup` v6.1.1 = `73e4699…`;
  - `actions/setup-node` v7.1.0 = `949feb2…`.
- Every `uses:` is pinned to 40 hex.
- `playwright test --list` loads with and without `PLAYWRIGHT_CHANNEL=chromium` (30 tests).
- The workflow file passes Prettier (it parses it).
- Not run here: `actionlint`, which would mean downloading a binary, and a Linux runner.

Verdict: **done**.
