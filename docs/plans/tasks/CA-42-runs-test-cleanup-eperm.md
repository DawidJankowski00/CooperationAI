---
id: CA-42
title: Run tests on Windows fail now and then removing their temporary folder (EPERM)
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
files: [packages/server/src/runs/run-manager.test.ts]
estimate: 0.5d
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# CA-42 — Run tests on Windows fail now and then removing their temporary folder (EPERM)

Plan: [00-main-plan.md](../00-main-plan.md) §3 (checks). Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

`pnpm check` is not turned red by a test's own cleanup. Found twice on 2026-11-30, in the review of CA-22 and while finishing CA-41: `run-manager.test.ts > RunManager (CA-30) > stop terminates the agent and leaves no child process alive (DoD)` failed with `Error: EPERM, Permission denied: '…\coop-runs-tree-…'`. The test itself passed; the `afterEach` `rmSync(dir, { recursive: true, force: true })` (`run-manager.test.ts:61`) runs while Windows still holds a handle of the killed process tree. Re-runs pass.

## Scope

- [ ] Cleanup that tolerates a short-lived lock: `rmSync` with `maxRetries`/`retryDelay` (as the e2e specs do since CA-38), and/or wait until the killed PIDs are gone before removing the folder
- [ ] The same for the other `.coop/runs` tests that spawn agents
- [ ] The test still fails when a child process really survives (the DoD guard of CA-30 stays proven)

## Definition of done (besides the common one)

- `pnpm exec vitest run packages/server/src/runs` 20 times in a row on Windows without an EPERM (output in the log)
- Sabotage of the CA-30 guard (single-PID kill) still fails the test

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
