---
id: LE-39
title: The browser tests pass on this machine without extra options
status: done
author: gemini
reviewer: claude
depends_on: []
blocked_by: []
branch: fix/playwright-workers
worktree: C:\dev\jmac-wt\LE-39
files: [apps/web/playwright.config.ts]
estimate: 0.25d
round: 0
merged: a947e45
blocked_reason:
---

# LE-39 — The browser tests pass on this machine without extra options

Plan: [06-local-edition.md](../06-local-edition.md) §9. Common definition of done: [README](README.md#common-definition-of-done-every-task).

Found when LE-36 was merged: `playwright.config.ts` sets no `workers`, so 8 browsers run at once against one API and one Vite dev server. The two longest tests (`account.spec.ts:95`, `offers.spec.ts:28`) take about 31 s then and 13–18 s with 3 workers; the limit is 30 s. Four of four runs with 8 workers failed, the one run with 3 workers passed 11/11 in the same total time (37 s).

## Goal

`pnpm exec playwright test` is stable here with no options and no retries.

## Scope

- A `workers` limit (measure 3 and 4); no longer test limit, which would hide real slowness.

## Definition of done (besides the common one)

- Five runs in a row of all browser tests against the real API on a fresh database, `--retries=0`, all green; the times in the log.

## Log (author)

- Commit `2cb14c5` on `fix/playwright-workers` (from `main` `b1f4de2`).
- **Change:** set `workers: 4` in `apps/web/playwright.config.ts` without raising the 30 s test timeout.
- **Comparison (all 107 browser tests against the real `Development` API on a fresh temp SQLite DB + storage, `--retries=0`, 2 skipped `local-edition.spec.ts`):**
  - Default (no `workers`, 8 browsers — also serves as the sabotage / before-fix proof): **failed (3 failed, 102 passed, 2 skipped)** in **109.1 s** — `account.spec.ts:27` (47.4 s), `account.spec.ts:95` (55.2 s), `offers.spec.ts:28` (44.8 s) all timed out.
  - `workers: 3`: **105 passed, 2 skipped** in **82.0 s** (`account.spec.ts:27` 13.2 s, `account.spec.ts:95` 17.9 s, `offers.spec.ts:28` 12.3 s).
  - `workers: 4`: **105 passed, 2 skipped** in **59.3 s** (`account.spec.ts:27` 11.5 s, `account.spec.ts:95` 15.5 s, `offers.spec.ts:28` 13.7 s) — ~23 s faster than 3 workers with ~15 s headroom below the 30 s limit.
- **5 consecutive runs** with `pnpm exec playwright test --retries=0` (no `--workers` flag, fresh DB per run):
  1. 105 passed, 2 skipped — **57.4 s** (`account.spec.ts:95` 15.0 s, `offers.spec.ts:28` 11.7 s)
  2. 105 passed, 2 skipped — **56.5 s** (`account.spec.ts:95` 14.6 s, `offers.spec.ts:28` 12.0 s)
  3. 105 passed, 2 skipped — **62.2 s** (`account.spec.ts:95` 15.6 s, `offers.spec.ts:28` 12.8 s)
  4. 105 passed, 2 skipped — **62.6 s** (`account.spec.ts:95` 15.5 s, `offers.spec.ts:28` 13.3 s)
  5. 105 passed, 2 skipped — **59.8 s** (`account.spec.ts:95` 14.5 s, `offers.spec.ts:28` 12.3 s)
- **Local checks:** `pnpm turbo run build test lint` 15/15 (`@jmac/web`: 171/171), `pnpm format:check` clean. No .NET code changed.

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (claude)

- **Scope & rules (`git diff main...HEAD`, `2cb14c5`):** one setting in `apps/web/playwright.config.ts`; the 30 s limit and the retries are untouched; no task IDs, plans or AI attribution; author is the owner.
- **Local checks in the worktree:** API Release build 0 warnings, `pnpm turbo run build test lint` 15/15 (all from the turbo cache), `format:check` clean. `dotnet test` not run: no .NET file changed.
- **Browser tests:** `pnpm exec playwright test --retries=0 --reporter=list`, no `CI`, real API, fresh database each time, 3 runs: 105 passed, 2 skipped, 4 workers each time. `account.spec.ts:95` 17.8 / 20.5 / 21.4 s, `offers.spec.ts:28` 15.5 / 15.8 / 17.8 s.
- **Sabotage repeated:** the old 8 workers (`--workers=8`, the code not edited): 2 failed (`account.spec.ts:27` 44.4 s, `:95` 41.1 s), 103 passed.
- **Findings:**
  - nit: the headroom is smaller than the log says: 8.6 s in the worst of my runs, not about 15 s. If it starts failing again, 3 workers is the next step.
  - nit: `workers: 4` is also a raise on a machine with fewer than 8 logical cores (Playwright's default is half of them); this computer has 16 and Actions are off, so nothing is affected today.
- **Verdict:** **approved (`done`)** — no `important` findings. Ready for the owner's merge.

Post-merge (owner's merge, claude): full check on `main` `54d3d26` (LE-38 and LE-39 together) — format (both solutions), both Release builds 0 warnings, pnpm 15/15, 1220 passed / 0 failed / 3 skipped, all browser tests without options 105 passed / 2 skipped (56 s). The first check on `a947e45` alone: browser tests 105 passed / 2 skipped, but the desktop Release build broke once (MSB4166, MSBuild nodes ended early; cause unknown, fine when repeated) and `OfferCvEndpointTests.Two_requests_at_once_add_one_file` failed with a 500: a race that was there before, LE-40.
