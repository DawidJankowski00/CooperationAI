---
id: CA-42
title: Run tests on Windows fail now and then removing their temporary folder (EPERM)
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
files: [packages/server/src/runs/run-manager.test.ts, packages/server/src/dispatch/simulation.test.ts, packages/server/src/server.test.ts]
estimate: 0.5d
branch: fix/runs-test-cleanup-eperm
worktree: C:\dev\CooperationAI-wt\CA-42
round: 1
merged: 03353df
issue:
blocked_reason:
---

# CA-42 — Run tests on Windows fail now and then removing their temporary folder (EPERM)

Plan: [00-main-plan.md](../00-main-plan.md) §3 (checks). Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

`pnpm check` is not turned red by a test's own cleanup. Found twice on 2026-11-30, in the review of CA-22 and while finishing CA-41: `run-manager.test.ts > RunManager (CA-30) > stop terminates the agent and leaves no child process alive (DoD)` failed with `Error: EPERM, Permission denied: '…\coop-runs-tree-…'`. The test itself passed; the `afterEach` `rmSync(dir, { recursive: true, force: true })` (`run-manager.test.ts:61`) runs while Windows still holds a handle of the killed process tree. Re-runs pass.

## Scope

- [x] Cleanup that tolerates a short-lived lock: `rmSync` with `maxRetries`/`retryDelay` (as the e2e specs do since CA-38), and/or wait until the killed PIDs are gone before removing the folder
- [x] The same for the other `.coop/runs` tests that spawn agents
- [x] The test still fails when a child process really survives (the DoD guard of CA-30 stays proven)

## Definition of done (besides the common one)

- `pnpm exec vitest run packages/server/src/runs` 20 times in a row on Windows without an EPERM (output in the log)
- Sabotage of the CA-30 guard (single-PID kill) still fails the test

## Log (author)

### Changes (`fix/runs-test-cleanup-eperm`, commit `832e410`)

- `packages/server/src/runs/run-manager.test.ts:61`: updated `afterEach` `rmSync` to `{ recursive: true, force: true, maxRetries: 15, retryDelay: 100 }` so short-lived Windows file/directory handles after killing a child process tree do not trigger `EPERM`.
- `packages/server/src/server.test.ts:133`: applied the same `{ recursive: true, force: true, maxRetries: 15, retryDelay: 100 }` to `afterEach` cleanup (covers the `Headless CLI agent runs endpoints (CA-30)` test).
- `packages/server/src/dispatch/simulation.test.ts:90`: aligned its `rmSync` retry window to `maxRetries: 15, retryDelay: 100`.

### 20x consecutive run check (DoD, Windows)

Ran `pnpm exec vitest run packages/server/src/runs` 20 times in a row:
```
Run 1/20: PASS ... Run 20/20: PASS
ALL_20_PASSED=20
```
0 failures, 0 `EPERM`.

### Sabotage proof (CA-30 single-PID kill, post-commit `832e410`)

Removed `'/T'` from `taskkill` in `packages/server/src/runs/process-tree.ts:26` (`['/PID', String(pid), '/F']`) and ran:
```
pnpm exec vitest run packages/server/src/runs/run-manager.test.ts -t "stop terminates the agent"
```
Result (`SABOTAGE_EXIT=1`):
```
FAIL  packages/server/src/runs/run-manager.test.ts > RunManager (CA-30) > stop terminates the agent and leaves no child process alive (DoD)
Error: Timed out after 2500ms waiting for condition.
 ❯ packages/server/src/runs/run-manager.test.ts:338:7
```
Restored with `git checkout -- packages/server/src/runs/process-tree.ts`, `git status --short` clean.

### Local checks

- Full `pnpm check` (`E2E_PORT=4342`): exit code 0 (`eslint`, `prettier --check`, `tsc`, `vitest` 45/45 files / 1037 tests, `build` + `bundle:web`, Playwright E2E **39/39 passed** in 25.4 s).

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (claude-code, claude)

Verdict: **done**. Reviewed `832e410` (`git diff main...HEAD`, 3 test files, one line each).

- The CA-30 guard stays proven: the author's sabotage repeated (`'/T'` removed from `taskkill` in `process-tree.ts`) → `stop terminates the agent and leaves no child process alive (DoD)` fails; restored, `cmp` identical.
- `pnpm exec vitest run packages/server` 5 times in a row: 60/60 each, no `EPERM`.
- Nit: Node's `rmSync` waits `retryDelay` × the try number, so 15 tries can wait up to ~12 s in total, above vitest's default 10 s hook timeout. A lock that long would show as a hook timeout instead of `EPERM`, still red, so it is not a problem in practice.
- Nit: `server.test.ts` and `simulation.test.ts` are outside `files`; they are the same one-line change, so accepted.
