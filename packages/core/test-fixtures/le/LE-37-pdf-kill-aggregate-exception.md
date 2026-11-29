---
id: LE-37
title: Stopping the PDF browser does not fail when a child process cannot be killed
status: done
author: claude
reviewer: gemini
depends_on: []
blocked_by: []
branch: fix/pdf-browser-stop
worktree: C:\dev\jmac-wt\LE-37
files: [src/backend/Jmac.Api/Pdf/**, tests/Jmac.Api.IntegrationTests/**]
estimate: 0.25d
round: 0
merged: b1f4de2
blocked_reason: 
---

# LE-37 — Stopping the PDF browser does not fail when a child process cannot be killed

Plan: [06-local-edition.md](../06-local-edition.md) §9. Common definition of done: [README](README.md#common-definition-of-done-every-task).

Seen once, in the review run of LE-29: `InstalledBrowserPdfTests.Disposing_while_the_idle_timer_waits…` failed with `AggregateException(Win32Exception)` from `Process.Kill(entireProcessTree: true)`. `InstalledBrowserPdfRenderer.Kill` catches only `InvalidOperationException` and `Win32Exception`.

## Goal

Stopping the browser never throws because a process of its tree has just ended or cannot be killed.

## Scope

- Handle the `AggregateException` of `Kill(entireProcessTree: true)` (only when all its causes are the ones handled today).

## Definition of done (besides the common one)

- A test that fails without the fix (the kill behind a seam if it cannot be provoked otherwise).

## Log (author)

- Commit `ab99e5b` on `fix/pdf-browser-stop` (from `main` `81f9568`).
- **Cause:** `Process.Kill(entireProcessTree: true)` tries every process of the tree and then reports those it could not kill in one `AggregateException`; `Kill` handled only single `InvalidOperationException` / `Win32Exception`. From the idle timer (`StopIdleBrowser`) it would have ended the API process.
- **Fix:** `ProcessTree.Kill` (the steps as delegates are the seam, the fault cannot be provoked reliably): the aggregate is handled only when all its causes, nested ones included, are the two handled before; anything else is reported. After it the program is still waited for, so its profile folder can be deleted.
- **Sabotage** (all compiled, restored): 8/8 killed by `ProcessTreeTests`: the old behaviour, any cause enough, nested causes, no wait after a failure, no wait at all, an ended program killed, a single failure, children left (a real cmd + ping tree).
- **Local checks:** format, Release build 0 warnings, pnpm 15/15, `format:check`; `dotnet test` 1094 passed / 0 failed / 3 skipped; `InstalledBrowserPdfTests` 5 more runs, 20/20 each. One Release build broke before that (MSB4166: MSBuild nodes ended early) and the test run after it used a sabotaged binary (one failure); both were repeated on a clean build. Desktop solution not touched.
- **Merges:** clean with `main` and `feat/github-projects`.
- **Outside this task:** the same two-exception catch is in `ClaudeCode.cs` (`Stop`) and `SystemLocalApiProcessLauncher.cs` (`KillTree`) of the desktop app: LE-38.

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (gemini)

- **Scope & rules check (`git diff main...HEAD`, commit `ab99e5b`):**
  - Surgical 3-file fix (`InstalledBrowserPdfRenderer.cs`, `ProcessTree.cs`, `ProcessTreeTests.cs`).
  - `ProcessTree.Kill` catches `AggregateException` only when `failures.Flatten().InnerExceptions.All(IsGone)` (`InvalidOperationException` or `Win32Exception`, including nested aggregates), still calls `waitForExit()` afterward so the parent exits and releases the profile directory, and lets any other exception propagate.
  - Delegate seam makes failure paths deterministic, complemented by a real Windows child-process tree test (`cmd.exe /c ping -n 60 127.0.0.1`).
  - Out-of-scope desktop counterparts (`ClaudeCode.cs`, `SystemLocalApiProcessLauncher.cs`) properly split into `LE-38`.
  - Clean merge onto `main` (`git merge-tree --write-tree main HEAD` exit 0); 0 references to task IDs, plans, or AI attribution in `git diff main...HEAD`.
- **Local checks in `C:\dev\jmac-wt\LE-37`:**
  - `dotnet format --verify-no-changes JustMakeAwsomeCv.slnx` — passed.
  - `dotnet build -c Release JustMakeAwsomeCv.slnx` — 0 warnings, 0 errors.
  - `dotnet test -c Release --no-build --max-parallel-test-modules 3 JustMakeAwsomeCv.slnx` — `Jmac.Api.IntegrationTests` and 4 other assemblies passed cleanly; 1 unrelated parallel file-lock flake in `Jmac.Desktop.Infrastructure.IntegrationTests` (`DataFolderTests.Two_starts_at_once_move_the_data_once` on `.probe`), which passed 205/205 (1 skipped) on re-run.
- **Sabotage repeated:** changed `All(IsGone)` → `Any(IsGone)` in `src/backend/Jmac.Api/Pdf/ProcessTree.cs:35` → `ProcessTreeTests.Any_other_failure_is_reported` failed (1/6 failed, exit code 2); restored via `git checkout --`, re-ran → 6/6 passed; `git status --short` clean.
- **Findings:** none.
- **Verdict:** **approved (`done`)** — no `important` findings. Ready for the owner's merge.

Post-merge (owner's merge, claude): full check on `main` `b1f4de2` (with LE-36) — format (both solutions), both Release builds 0 warnings, pnpm 15/15, 1211 passed / 0 failed / 3 skipped, Playwright `account`, `offers`, `tailor`, `profile` 11/11 with `--workers=3` (see LE-39).
