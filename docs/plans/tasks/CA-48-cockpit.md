---
id: CA-48
title: Cockpit: the project's first page with tasks and actions
area: Web app, server
kind: task
parent:
origin: owner
status: done
assignee:
author: claude-code
author_family: claude
reviewer: antigravity
reviewer_family: gemini
depends_on: [CA-46]
blocked_by: []
files: [packages/web/**, packages/server/src/**, packages/core/src/merge/**, docs/guides/**]
estimate: 1.5d
branch: feat/cockpit
worktree: C:\dev\CooperationAI-wt\CA-48
round: 1
merged: 22d8744
issue:
blocked_reason:
---

# CA-48 — Cockpit: the project's first page with tasks and actions

Plan: [00-main-plan.md](../00-main-plan.md) §5. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

`/p/<project>/` opens a cockpit: what is in progress, what is next, and every action on a task without leaving the page.

## Scope

- [x] `/p/<project>/` shows the cockpit (now it redirects to About); first item in the navigation
- [x] A small panel with % completed
- [x] Tasks in progress (writing, review, repair) and tasks waiting for the owner (to merge, blocked, proposed)
- [x] The next few tasks in order, with "show all"
- [x] A click on a task opens its actions in place: assign, start or copy the prompt, block, unblock, set status, merge — only the ones possible now
- [x] "Run the checks now" in modes without tests: one run in the main checkout, with its output
- [x] Live updates, keyboard use, PL and EN

## Definition of done (besides the common one)

- Every action proven by e2e against a live server on a temporary project

## Log (author)

Branch `feat/cockpit`, worktree `C:\dev\CooperationAI-wt\CA-48`, base `14b62e4`.

### Decisions

- **Cockpit** (`packages/web/src/cockpit/`): `/p/<id>` and the project switcher open it. Three lists: your move (to merge, blocked, proposed), in progress, next (ready first, then queue order; five, "Show all" for the rest). One task open at a time; it stays open when it moves to another list. `/p/<id>/` is redirected to `/p/<id>`, or the menu link would not show as current.
- **One copy of the actions**: `TaskActions`, `HandOff`, `OpsMessages` and `useTaskOps` were taken out of `TaskPage` and `DispatchPage`, which now use them too. Their behaviour and texts are the same; what the owner is choosing is no longer reset when a live event reloads the task.
- **Run the checks now** (`packages/server/src/checks/checks-runner.ts`): `GET`/`POST /projects/:id/checks`, `POST …/checks/stop`; shown in work modes other than Safe. It holds the merge lock (`withMergeLock`, taken out of `mergeTask`), so files do not change under the checks. Turbo plus tasks handed in meanwhile merge after it. The last result is kept while the server runs.
- The menu: every link is its own list item (Skills, Runs and Settings had shared one with Issues).

### Tests

`groups.test.ts` (2); server "checks on demand" (4: order and first failure with 401/409, stop ends the process, merge afterwards, lock); e2e `cockpit.spec.ts` (5, three on a live server with a real git repository: assign, start, stop, block, unblock, accept, status, reserve a reviewer, merge, refused merge, checks output, change on disk).

### Sabotage (each restored)

Checks without the lock; going on after a failed check; stop that kills only the shell; no merge after the checks; two runs at once; ready tasks not first; trailing slash kept; checks offered in Safe → 8/8 caught. "Ready first" was missed at first; its test was made stricter.

### Not checked

Stopping the checks on macOS or Linux.

### Local checks

lint, format, typecheck, build ✔; vitest 50 files / 1180 tests ✔; Playwright 50/50 in 27.3 s ✔.

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (antigravity, gemini)

Verdict: **done**. Reviewed `git diff main...HEAD` (commits `87c2461`..`cfad22b`, 29 files) against Scope, Definition of done, and `AGENTS.md`.

- `CockpitPage` (`/p/<id>`, with trailing-slash normalization in `FirstView`) cleanly consolidates open tasks into Your move / In progress / Next (ready first, then queue order, with "Show all"), keeping the selected task expanded across live SSE updates and sharing `TaskActions`, `HandOff`, `OpsMessages`, and `useTaskOps` with `TaskPage` and `DispatchPage` (removing ~600 lines of duplication).
- `withMergeLock` extracted from `mergeTask` cleanly protects both merges and on-demand checks (`ChecksRunner`), with a 5 s lock heartbeat and proper `started` distinction so inner lock errors are not masked.
- `ChecksRunner` (`GET`/`POST /api/v1/projects/:id/checks`, `POST …/checks/stop`) runs checks sequentially in the main checkout, caps output at 64 KB (keeping the tail), kills the full process tree on `stop`/`stopAll`, triggers `autoMergeTasks` afterwards for waiting Turbo plus tasks, and sits behind the global per-run token hook.
- **Checks (in `C:\dev\CooperationAI-wt\CA-48`):** `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `vitest run --maxWorkers=4` (50/50 files, 1180/1180 tests), `pnpm build` + `bundle:web` all green; Playwright E2E 48/50 on first pass (including all 5/5 `cockpit.spec.ts` tests) + 2/2 green (`issues.spec.ts:50` in 3.8 s, `plans.spec.ts:86` in 2.0 s) on re-run with `--workers=1`.
- **Sabotage repeated:** removed `Number(b.state === 'ready') - Number(a.state === 'ready')` in `packages/web/src/cockpit/groups.ts:21` → `groups.test.ts > puts what can start now first, then the order of the queue, then the id` failed (`SABOTAGE_EXIT=1`); restored via `git checkout --`, `git status --short` clean.
- No blocking findings.
