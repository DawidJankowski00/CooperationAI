---
id: CA-38
title: Live e2e tests sometimes wait about 60 s
area: Release
kind: task
parent:
origin: agent:claude-code
status: todo
assignee:
author:
author_family:
reviewer:
reviewer_family:
depends_on: []
blocked_by: []
files: [packages/web/e2e/**, packages/server/src/server.ts]
estimate: 0.5d
branch:
worktree:
round: 0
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

- [ ] Measure where the time goes in a slow run (Playwright trace, timestamps around `server.start()`, the clicks and `server.close()`)
- [ ] Fix the cause (e.g. close idle/SSE connections on `close()`, or end the event stream from the page before closing)
- [ ] Remove `test.slow()` from the live merge test if it is no longer needed
- [ ] `pnpm e2e` ten times in a row without a failure and without a run above 30 s

## Definition of done (besides the common one)

- Ten consecutive `pnpm --filter @cooperationai/web e2e` runs green, each under 30 s (output in the log)

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
