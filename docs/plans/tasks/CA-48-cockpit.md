---
id: CA-48
title: Cockpit: the project's first page with tasks and actions
area: Web app, server
kind: task
parent:
origin: owner
status: review
assignee:
author: claude-code
author_family: claude
reviewer:
reviewer_family:
depends_on: [CA-46]
blocked_by: []
files: [packages/web/**, packages/server/src/**, packages/core/src/merge/**, docs/guides/**]
estimate: 1.5d
branch: feat/cockpit
worktree: C:\dev\CooperationAI-wt\CA-48
round: 0
merged:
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
