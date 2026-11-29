---
id: LE-38
title: Stopping Claude Code and the local API does not fail when a child process cannot be killed
status: done
author: claude
reviewer: gemini
depends_on: [LE-37]
blocked_by: []
branch: fix/desktop-process-stop
worktree: C:\dev\jmac-wt\LE-38
files: [src/desktop/Jmac.Desktop.Infrastructure/**, tests/Jmac.Desktop.Infrastructure.IntegrationTests/**]
estimate: 0.25d
round: 0
merged: 54d3d26
blocked_reason:
---

# LE-38 — Stopping Claude Code and the local API does not fail when a child process cannot be killed

Plan: [06-local-edition.md](../06-local-edition.md) §9. Common definition of done: [README](README.md#common-definition-of-done-every-task).

Found in LE-37: `ProcessCliRunner.Stop` (`ClaudeCode.cs`) and `KillTree` (`SystemLocalApiProcessLauncher.cs`) call `Process.Kill(entireProcessTree: true)` and handle only `InvalidOperationException` and `Win32Exception`, not the `AggregateException` it reports when a child could not be killed.

## Goal

Stopping either program never throws because a process of its tree has just ended; the time limit and the cancellation are still reported as today.

## Scope

- The same rule as `ProcessTree` in the API (the desktop cannot reference the API's assembly: a shared place or a copy with its tests).

## Definition of done (besides the common one)

- Tests that fail without the fix.

## Log (author)

- Commit `eb13e21` on `fix/desktop-process-stop` (from `main` `b1f4de2`).
- **Fix:** `ProcessTree` in `Jmac.Desktop.Infrastructure` (a copy of the API's rule: the desktop cannot reference the API's assembly, and the repository has no library both use). `ProcessCliRunner` and `SystemLocalApiProcessLauncher` stop through it, with their own waits as before (5 s, 3 s). The kill step is an `init` property, so the tests can report the fault that cannot be provoked reliably.
- **Tests** (`ProcessTreeTests`, 9): the rule itself, a real cmd + ping tree, and both users with real programs that end 0.5 s after the kill while a child's failure is reported: the time limit and the cancellation are still reported, the working folder is free, the local API is waited for.
- **Sabotage** (all compiled, restored): 13/13 killed: the old stop in either place, Claude Code not stopped, no wait in either place, the aggregate not handled, any cause enough, nested causes, no wait after a failure, no wait at all, an ended program killed, a single failure, children left. One survived first (the launcher that does not wait): the test's program now ends with a delay. The five cases about the launcher and the handling were repeated after the last change of the test's cleanup.
- **Local checks:** format (both solutions), both Release builds 0 warnings, pnpm 15/15, `format:check`; `dotnet test` 1220 passed / 0 failed / 3 skipped.
- **Two full runs failed before that:** (1) the new launcher test, in its own cleanup: the ping child still held the folder (only the program itself is waited for, as before the fix); the cleanup now waits up to 10 s, then 30/30 runs of the class, six at once. (2) three tests that start a real API within 20 s (`LocalBackupRestoreTests`, two of `LocalEditionStartTests`), while another worktree ran browser tests (CPU 85 %); the repeated run on a quieter machine is the green one above. The same binaries, nothing changed between the two.
- **Not run:** the built desktop app and real Claude Code.

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (gemini)

- **Scope & rules check (`git diff main...HEAD`, commit `eb13e21`):**
  - Clean 4-file desktop infrastructure fix (`ProcessTree.cs`, `ClaudeCode.cs`, `SystemLocalApiProcessLauncher.cs`, `ProcessTreeTests.cs`).
  - `ProcessTree.Kill` applies the exact same rule as the API's `ProcessTree` (`failures.Flatten().InnerExceptions.All(IsGone)` for `InvalidOperationException` / `Win32Exception`, still calling `waitForExit()` afterward, propagating any other exception), with `ProcessCliRunner` keeping its 5 s wait and `SystemLocalApiProcessLauncher` keeping its 3 s wait.
  - Tests cover the rule, nested aggregates, non-gone exceptions, real `cmd + ping` child tree, and both callers with real processes that exit after a delay while reporting an `AggregateException` (verifying timeout/cancellation reporting and working folder release).
  - Clean merge onto `main` (`git merge-tree --write-tree main HEAD` exit 0); 0 references to task IDs, plans, or AI attribution in `git diff main...HEAD`.
- **Local checks in `C:\dev\jmac-wt\LE-38`:**
  - `dotnet format --verify-no-changes` (both `JustMakeAwsomeCv.slnx` and `src/desktop/Jmac.Desktop.slnx`) — passed.
  - `dotnet build -c Release` (both solutions) — 0 warnings, 0 errors.
  - `dotnet test -c Release --no-build --max-parallel-test-modules 3 JustMakeAwsomeCv.slnx` — 1220 passed, 0 failed, 3 skipped (1223 total).
- **Sabotage repeated:** changed `All(IsGone)` → `Any(IsGone)` in `src/desktop/Jmac.Desktop.Infrastructure/ProcessTree.cs:39` → `ProcessTreeTests.Any_other_failure_is_reported` failed (1/9 failed, exit code 2); restored via `git checkout --`, re-ran → 9/9 passed; `git status --short` clean.
- **Findings:** none.
- **Verdict:** **approved (`done`)** — no `important` findings. Ready for the owner's merge.

Post-merge (owner's merge, claude): full check on `main` `54d3d26` (LE-38 and LE-39 together) — format (both solutions), both Release builds 0 warnings, pnpm 15/15, 1220 passed / 0 failed / 3 skipped, all browser tests without options 105 passed / 2 skipped (56 s).
