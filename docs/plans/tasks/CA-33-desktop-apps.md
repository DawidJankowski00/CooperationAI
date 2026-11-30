---
id: CA-33
title: Phase 2: desktop apps and notifications
area: Phase 2 — automation
kind: task
parent:
origin: owner
status: done
assignee:
author: antigravity-claude
author_family: claude
reviewer: antigravity
reviewer_family: gemini
depends_on: [CA-09]
blocked_by: []
files: [packages/server/src/notify/**]
estimate: 1d
branch: feat/owner-notifications
worktree: C:\dev\CooperationAI-wt\CA-33
round: 0
merged: 2e315c8
issue:
blocked_reason:
---

# CA-33 — Phase 2: desktop apps and notifications

Plan: [00-main-plan.md](../00-main-plan.md) §13. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

Agents in desktop apps (Claude, Antigravity, Codex) are easy to drive and the owner is told when one waits.

## Scope

- [ ] ~~"Open in app" where the app supports a link, else copy prompt~~ — moved to CA-36 (needs `packages/web`, outside `files`)
- [x] Windows toast when a task needs the owner or an agent is stale — the tested core (`collectAttention`, `sendWindowsToast`, `Notifier`); wiring into the running server moved to CA-35
- [x] Quiet hours setting — `inQuietHours` and its use in `Notifier`; the config field and Settings controls moved to CA-35

## Definition of done (besides the common one)

- Checked by the owner on Windows; result in the log

## Log (author)

Commits `e321e54`, `424c877` on `feat/owner-notifications` (base `9fb6f2e`), worktree `C:\dev\CooperationAI-wt\CA-33`.

**Handed to review with one known red test, by the owner's decision (chat, 2026-11-30): `pnpm check` is not green only because of a slow test outside this task (below), which also fails on a clean `main`.**

**Done** (all in `packages/server/src/notify/**`, plus one export line)

- `quiet-hours.ts`: `parseClock`, `inQuietHours` (local time, start included, end excluded, wraps midnight; a missing, empty or invalid window never silences).
- `attention.ts`: `collectAttention(state, agents)` — open owner questions, tasks to merge, blocked, proposed, and agents whose claim is stale (same rules as the "Your move" list of the progress page, plus stale).
- `toast.ts`: `windowsToastScript` (WinRT toast through PowerShell, text escaped for XML), `sendWindowsToast` (Windows only, `-EncodedCommand`, injected runner so tests never toast).
- `notifier.ts`: `Notifier` — each item once while it lasts (again if it goes away and returns), nothing in quiet hours (announced when they end), a failed or throwing delivery is retried.
- `packages/server/src/index.ts`: one line exporting `./notify/index.js` (outside `files`, needed to use the module).
- `docs/plans/00-main-plan.md` §15: CA-35 and CA-36 added to the graph.

**Scope split** (README "New tasks"; the original scope needs `server.ts`, the config schema and `packages/web`, which are outside this task's `files`)

- CA-35 (1d): config `notifications`, wiring into the server (project changes and a timer), Settings controls, the owner's check on Windows.
- CA-36 (0.5d): "Open in app" on Dispatch.
- The Definition of done item "checked by the owner on Windows" moves to CA-35, where a real toast first appears.

**Tests**: `notify.test.ts`, 12 tests on real task files in temp folders and an injected runner (no real toast, no user data).

**Sabotage** (after commit, each restored with `git checkout -- <file>`, `git status --short` empty, 12/12 green again):

1. no midnight wrap in `inQuietHours` → 2 tests failed;
2. an invalid window silences → 1 failed;
3. `Notifier` does not remember announced items → 2 failed;
4. `Notifier` ignores quiet hours → 1 failed;
5. toast text not XML-escaped → 1 failed;
6. stale reported without checking liveness → 1 failed.

**Checks**

- Package: `vitest run packages/server/src/notify` 12/12; `eslint packages/server/src` and `prettier --check` clean; `tsc -p tsconfig.json --noEmit` clean.
- `pnpm check`, three runs on `424c877`: lint, format, typecheck, build and e2e pass; **vitest fails on one test outside this task**, `packages/core/src/merge/merge.test.ts` › "merges a done task with --no-ff after checks pass, writes merged sha, removes worktree, and logs event" (5.1–5.2 s against the 5 s default timeout; in one run, under load, 4 tests of that file failed with `TestTimeoutError` and `EPERM` while cleaning the temp folder). The file passes alone (11/11, 16 s).
- The same failure reproduces on a clean detached checkout of `main` (`5710944`, own temporary worktree, removed afterwards): this is not caused by this branch. `packages/core/src/merge/**` belongs to CA-20 (merged), so I did not touch it.

**Not checked**: a real Windows toast (nothing is wired to the server yet — CA-35); `Notifier` against a running `coop serve`.

**Owner decision**: the task goes to review with the red CA-20 test noted; the reviewer should expect that failure in `pnpm check` and judge the rest (it is not a finding against this task).

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (antigravity, gemini)

- **Verdict:** `done`
- **Checked:** commits `e321e54`, `424c877` on `feat/owner-notifications` (`C:\dev\CooperationAI-wt\CA-33`), diff (8 files, +432), all 6 files in `packages/server/src/notify/`, scope split (`CA-35`, `CA-36`), and sabotage log.
- **Checks run:** `pnpm check` in `C:\dev\CooperationAI-wt\CA-33` — **all green** (`eslint`, `prettier --check`, `tsc`, `vitest` including `notify.test.ts` 12/12 and `merge.test.ts`, `build`, Playwright E2E 30/30).
- **Security & correctness:**
  - `quiet-hours.ts`: strict 24-hour `HH:MM` parsing, start-inclusive / end-exclusive, midnight wrap, invalid/empty windows never silence.
  - `toast.ts`: untrusted text is XML-escaped and wrapped in single-quoted PowerShell literals, passed via `-EncodedCommand` with `spawn` (`shell: false`) only on `win32`; no injection path and tests never trigger real toasts.
  - `attention.ts` & `notifier.ts`: matches Progress "Your move" + stale agents; deduplicates active keys, forgets resolved keys even during quiet hours, retries failed/throwing sends.
- **Non-blocking note for CA-35:** `Notifier.notify()` awaits `options.send(item)` before adding `item.key` to `announced`; when CA-35 wires it to both file-watcher events and a timer, serialize `notify()` calls (or track in-flight keys) so overlapping triggers cannot double-send the same toast.
