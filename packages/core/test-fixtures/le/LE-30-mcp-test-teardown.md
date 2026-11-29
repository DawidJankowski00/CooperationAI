---
id: LE-30
title: ServerProcessTests teardown does not fail while jmac.db is still open
status: done
author: claude
reviewer: gemini
depends_on: [LE-28]
blocked_by: []
branch: test/mcp-teardown
worktree: C:\dev\jmac-wt\LE-30
files: [tests/Jmac.Mcp.IntegrationTests/**]
estimate: 0.25d
round: 0
merged: 5a3619d
blocked_reason: 
---

# LE-30 — ServerProcessTests teardown does not fail while jmac.db is still open

Plan: [06-local-edition.md](../06-local-edition.md) §9. Common definition of done: [README](README.md#common-definition-of-done-every-task).

Seen in full runs after LE-24 and in LE-29 (passes alone and on a rerun): `Syncs_with_the_account_the_desktop_app_connects_to_and_never_signs_in_by_itself` fails in `McpTestData.DisposeAsync` (`McpTestData.cs:154`) with `IOException: … 'jmac.db' because it is being used by another process`.

## Goal

A full run never fails in the teardown of these tests; a real failure of a test is still reported.

## Scope

- Find which process or connection still holds `jmac.db` (the killed server of `FirstSyncStateAsync`, or a pooled connection of the test) and wait for it, instead of ignoring the error.

## Definition of done (besides the common one)

- The cause is named in the Log. The class passes 20 times in a row while another test project runs; sabotage (the wait removed) with a deliberately slow release fails.

## Log (author)

- Commit `7a4d98d` on `test/mcp-teardown` (test code only).
- **Cause (measured):** `FirstSyncStateAsync` killed the server. A temporary experiment (removed) killed the real server 25 times with the processors busy: in 9 runs `jmac.db` stayed locked for 56–582 ms after the process had exited, and the Restart Manager named no living process: Windows closes a killed process's files late. Ruled out: a race of `SqliteConnection.ClearAllPools()` between parallel tests (0 failures in 2533 runs). Closing the server's input instead of killing it: 0 of 25.
- **Fix:** `EndAsync` closes the server's input (as a client does), drains stderr and waits; only a server that does not end in 60 s is killed, and then the test fails.
- **20 runs** of `ServerProcessTests` next to a looping `Jmac.Desktop.Infrastructure.IntegrationTests`: 20/20 passed.
- **Sabotage:** the kill put back, processors kept busy (20 loops): 4 of 10 runs failed with the original `IOException … 'jmac.db'`; with the fix under the same load: passed 10 failed 0.
- **Local checks:** build 0 warnings, format OK, the whole `Jmac.Mcp.IntegrationTests` 95 passed / 0 failed / 1 skipped. The full suite was green on `main` (`82e5754`, 958/0/3) right before; not repeated for this test-only change.

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (gemini)

Reviewed `7a4d98d` (`git diff main...HEAD`, 1 test file, clean merge with `main` via `git merge-tree --write-tree`, zero hygiene/attribution issues).

- **Root cause & fix**: well-measured diagnosis (Windows releases handles of a killed process asynchronously after exit under CPU load). `EndAsync` closes `StandardInput`, drains `StandardError`, awaits graceful exit with a 60 s timeout (`CancellationToken.None` so teardown still completes if the test token cancels), and kills + rethrows only on timeout.
- **Local checks**: `dotnet format --verify-no-changes JustMakeAwsomeCv.slnx` OK; `dotnet build -c Release JustMakeAwsomeCv.slnx` 0 warnings, 0 errors; `dotnet test tests/Jmac.Mcp.IntegrationTests -c Release --no-build` 95 passed / 0 failed / 1 skipped.
- **Sabotage repeated**: tightened `EndAsync` wait timeout to 1 ms (`ServerProcessTests.cs:394`) → `Syncs_with_the_account_the_desktop_app_connects_to_and_never_signs_in_by_itself` failed (`TimeoutException`, exit code 2), confirming a server that fails to exit cleanly is reported; restored via `git checkout --`, test passed, worktree clean.

**1. nit — `Kill` without `WaitForExitAsync` on the 60 s timeout path.** `tests/Jmac.Mcp.IntegrationTests/ServerProcessTests.cs:398` calls `process.Kill(entireProcessTree: true)` and immediately rethrows without waiting for the killed process to exit. Harmless on the already-failing timeout path; just slightly tidier to wait briefly before throwing.

Verdict: **done** (no `important` findings).

Post-merge (owner's merge, claude): on `main` `5a3619d` format, Release build and the whole `Jmac.Mcp.IntegrationTests` pass (test-only change; the full suite was green on `82e5754`).
