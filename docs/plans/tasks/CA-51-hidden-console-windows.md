---
id: CA-51
title: The background server opens dozens of terminal windows on Windows
area: Server
kind: task
parent:
origin: owner
status: done
assignee:
author: claude-code
author_family: claude
reviewer:
reviewer_family:
depends_on: [CA-49]
blocked_by: []
files: [eslint.config.js, packages/core/src, packages/server/src, packages/cli/src]
estimate: 0.5d
branch: fix/hidden-console-windows
worktree: C:\dev\CooperationAI-wt\CA-51
round: 0
merged: 996d97d
issue:
blocked_reason:
---

# CA-51 — The background server opens dozens of terminal windows on Windows

Plan: [00-main-plan.md](../00-main-plan.md) §4.5. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

A server started from the desktop shortcut (0.3.0) has no console. Windows then gives every console program it starts (`git`, a check before a merge) a new visible terminal window, on each refresh and for each project. No such window may appear.

## Scope

- [x] Every program started by core, server and cli passes `windowsHide`
- [x] A lint rule refuses a new call without it
- [x] A measurement starts a process without a console, as the shortcut does, and shows that the git calls open no window (by hand: an automated one would open windows on the developer's screen when it fails)

## Definition of done (besides the common one)

- A real check on Windows: a process without a console lists worktrees, no new terminal windows.

## Log (author)

**Cause.** `coop app` starts the server detached, so it has no console. 14 files called `git` (or a check before a merge) without `windowsHide`. `listTaskWorktrees` inspects all worktrees in parallel: on the owner's computer about 20 consoles were created within one second, and the 22 windows stayed open.

**Fix.** `windowsHide: true` on every call in core, server and cli. One exception, marked in the code: the Edge/Chrome app window, which the option would hide. New ESLint rule (`no-restricted-syntax`) for `spawn`/`exec`/`execFile` and their variants in `packages/{core,adapters,server,mcp,cli}/src`, tests excluded.

**Sabotage / proof.**
- Lint rule: its first version also refused correct calls (24 errors with the fix in place); corrected, 0 errors now. With the final rule: `windowsHide` removed from `manage.ts` → `19:30 error Pass windowsHide: true…`; restored → clean.
- Windows, counted with `EnumWindows` around a detached process that lists 2 worktrees of a temporary repository: old build **3 new windows**, new build **0** (run before and after the old one), same result returned.

**Checks.** lint, format, typecheck, build ok. vitest 1235/1236: "picks the next free port when the preferred port is busy" failed because the next port was taken by another process; that file passed 32/32 when run again. Playwright 59/59. The whole server with open pages was not measured, only the worktree list.

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

**Merged without a review.** The owner decided this in the chat on 2026-12-27 ("Scal bez review"), because 0.3.0 opens the windows on every use. No model of another family has reviewed this change.
