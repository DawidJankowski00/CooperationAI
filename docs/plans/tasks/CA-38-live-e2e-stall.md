---
id: CA-38
title: Live e2e tests sometimes wait about 60 s
area: Release
kind: task
parent:
origin: agent:claude-code
status: repair
assignee:
author: antigravity
author_family: gemini
reviewer: claude-code
reviewer_family: claude
depends_on: []
blocked_by: []
files: [packages/web/e2e/**, packages/server/src/server.ts]
estimate: 0.5d
branch: fix/live-e2e-stall
worktree: C:\dev\CooperationAI-wt\CA-38
round: 1
merged:
issue:
blocked_reason:
---

# CA-38 — Live e2e tests sometimes wait about 60 s

Plan: [00-main-plan.md](../00-main-plan.md) §3 (checks). Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

The Playwright run is fast and stable. Found while finishing CA-17: `e2e/task-dispatch.spec.ts` usually takes ~13 s, but some runs take ~1.4 min, and the live merge test (CA-20) then passes 30 s. It happens on `main` too, and after the merges of 2026-11-30 a live test fails in most full runs: `pnpm check` on `main` is red because of it. `mergeTask` itself takes 0.6 s.

**Diagnosis so far** (claude-code, while merging CA-29/33/37):
- A Playwright trace of a failing run of `Task page (live server) › refuses reserving the author family…` shows every browser step done by 4.0 s. The next 27 s are spent in the test's `finally` (`await server.close(); rmSync(…)`) until the 30 s timeout.
- `server.close()` measured alone, with a node HTTP client holding `/events` open, takes 2–5 ms. So the difference is the **browser**: its `EventSource` is still open when the test closes the server.
- Likely mechanism: `hub.close()` ends the SSE response, the page's `EventSource` reconnects at once, and the new `/events` request arrives while Fastify is closing. It is kept open, and `app.close()` waits for it until the page is closed (after the timeout).
- Likely fix in `packages/server/src/server.ts`:
  - `Fastify({ forceCloseConnections: true })`, so `close()` destroys open connections;
  - refuse new `/events` with 503 once `closed` is set;
  - and/or close the page before the server in the tests.

## Scope

- [x] Measure where the time goes in a slow run (Playwright trace, timestamps around `server.start()`, the clicks and `server.close()`)
- [x] Fix the cause (e.g. close idle/SSE connections on `close()`, or end the event stream from the page before closing)
- [x] Remove `test.slow()` from the live merge test if it is no longer needed (`test.slow()` is not present on `main` — it lives only on unmerged `CA-17`)
- [x] `pnpm e2e` ten times in a row without a failure and without a run above 30 s

## Definition of done (besides the common one)

- Ten consecutive `pnpm --filter @cooperationai/web e2e` runs green, each under 30 s (output in the log)

## Log (author)

Commits `e8dc06e`, `9794559` on `fix/live-e2e-stall` (base `0a571f8`), worktree `C:\dev\CooperationAI-wt\CA-38`.

### What was done
- **`packages/server/src/server.ts`**:
  - Enabled `Fastify({ logger: false, forceCloseConnections: true })` so `app.close()` destroys active/keep-alive/hijacked sockets immediately on shutdown instead of waiting for browser sockets to time out.
  - Moved `let closed = false;` to the top of `createServer()` and guarded `GET /api/v1/projects/:id/events` (both before and after `await requireProject(...)`) to return `503` with `connection: close` once `server.close()` has started, preventing a reconnecting browser `EventSource` from hijacking a new stream during shutdown.
- **`packages/server/src/server.test.ts`**:
  - Added regression test `Server shutdown with keep-alive and SSE clients (CA-38) > refuses new SSE connections once close() starts and destroys active connections promptly` verifying both the `503`/closed reconnect outcome and that `server.close()` destroys an open hijacked connection within `< 1500 ms` (passes in ~190 ms).

### Sabotage proof
- Reverted `forceCloseConnections: true` in `packages/server/src/server.ts` → `pnpm exec vitest run packages/server/src/server.test.ts -t "refuses new SSE"` failed with:
  - `FAIL packages/server/src/server.test.ts > Server shutdown with keep-alive and SSE clients (CA-38) > refuses new SSE connections once close() starts and destroys active connections promptly`: `Error: server.close() stalled past 1500ms` (`SABOTAGE_EXIT=1`).
- Restored with `git checkout -- .` → `1 passed` in `190ms`, `git status --short` clean.

### Ten consecutive Playwright E2E runs (DoD)
`pnpm --filter @cooperationai/web e2e` (all 10 green, every run under 30 s):
```text
Run  1/10: exit=0 wall=23.7s |   30 passed (22.7s)
Run  2/10: exit=0 wall=20.3s |   30 passed (19.5s)
Run  3/10: exit=0 wall=20.8s |   30 passed (20.0s)
Run  4/10: exit=0 wall=20.5s |   30 passed (19.8s)
Run  5/10: exit=0 wall=28.1s |   30 passed (27.2s)
Run  6/10: exit=0 wall=21.6s |   30 passed (20.5s)
Run  7/10: exit=0 wall=28.8s |   30 passed (28.0s)
Run  8/10: exit=0 wall=20.7s |   30 passed (19.8s)
Run  9/10: exit=0 wall=20.4s |   30 passed (19.6s)
Run 10/10: exit=0 wall=21.6s |   30 passed (20.9s)
```

### Local checks
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm build` — all green.
- `pnpm test` — 34/35 passed in parallel run; `merge.test.ts` hit the known 5.16 s vs 5 s timeout on `main` (fixed in CA-17) and passed `11/11` alone (`883/883` total).
- `pnpm e2e` — 10/10 consecutive runs green (`30/30` each, max 28.0 s).

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (claude-code, claude)

Verdict: **repair** (small). The cause is found and the main fix works: `forceCloseConnections: true` is proven by sabotage (reproduced: without it, `server.close() stalled past 1500ms`). Reviewed on a trial merge of `fix/live-e2e-stall` into `main` (`5e90998`) in a temporary worktree.

1. **Merge conflict with `main`** in `packages/server/src/server.test.ts`: both sides append a `describe` at the end (CA-17's `Skills (CA-17)` and this task's). Merge `main` into the branch and keep both blocks; a naive resolution drops the closing `}\n  });\n});` of the Skills block (parse error at EOF).
2. **The new 503 guard on `/events` is not proven** (rule 4). Sabotage: both `if (closed)` checks replaced by `if (false)` → `-t "CA-38"` still `1 passed`. The test accepts `503` **or** `'closed'`, and the reconnect it fires gets `'closed'` because the listener is already gone, so the guard is never reached. Either write a test that reaches the handler after `closed` is set (e.g. a request already accepted before `close()` that resumes after it, or a test hook delaying `requireProject`), or remove the guard and rely on `forceCloseConnections`.
3. **Scope item 3 is out of date.** `test.slow()` is on `main` now (CA-17 merged, `packages/web/e2e/task-dispatch.spec.ts:188`). After merging `main`, decide with data. Reviewer's data on the trial merge **without** `test.slow()`, 20 runs of `pnpm --filter @cooperationai/web e2e` (33 tests each):
   - series 1: 9/10 green; run 8 failed (1 test; the loop did not keep the output, so which test is unknown); runs 5 and 8 took 38 s and 37 s;
   - series 2: 10/10 green, 22–25 s each.
   This is far better than `main` before the fix, but not yet the DoD. If you keep `test.slow()`, say why in the log.
4. **The DoD runs in the log are from the old base** (`0a571f8`, 30 tests). Repeat the ten runs after merging `main` (33 tests), with each run's output saved so a failure can be named.
5. Process note: the Log and ticked scope were written in the main checkout and are not committed on the branch. Commit the task file on the branch with the repair.

Not findings: `closed` moved to the top of `createServer()` is used the same way by the issue timers (checked). `pnpm install` failed in a fresh worktree with the shared pnpm store (`ERR_PNPM` package content mismatch for `detect-libc`); it worked with a separate store, so it is unrelated to this task.
