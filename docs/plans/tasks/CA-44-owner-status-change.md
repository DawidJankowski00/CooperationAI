---
id: CA-44
title: Owner changes a task's status from the browser
area: Web app
kind: task
parent:
origin: owner
status: done
assignee:
author: claude-code
author_family: claude
reviewer: antigravity
reviewer_family: gemini
depends_on: []
blocked_by: []
files: [packages/core/src/tasks/**, packages/core/src/agents/rules.ts, packages/server/src/server.ts, packages/server/src/project-store.ts, packages/web/src/task/**, packages/web/src/api/**, packages/web/src/i18n/**, packages/web/e2e/**]
estimate: 1d
branch: feat/owner-status-change
worktree: C:\dev\CooperationAI-wt\CA-44
round: 1
merged: db4b32d
issue:
blocked_reason:
---

# CA-44 — Owner changes a task's status from the browser

Plan: [00-main-plan.md](../00-main-plan.md) §4.2 (statuses), §7 (task page). Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

The owner can set a task's status on its page in one step (e.g. back to `todo`, to `done`, to `repair`) instead of only through the step actions (accept, release, block/unblock, merge). The change follows the same rules as everywhere else and is written to the event log.

## Scope

- [x] Core: owner action `set_status` (`todo`, `in_progress`, `review`, `repair`, `done`, optional reason). Refused for merged tasks, epics, the current status, and `in_progress`/`review`/`repair` without an author. Back to `todo` frees the task (author and reviewer cleared, as "release"); leaving `blocked` clears its reason. `blocked` stays with "Block" (needs a reason), `proposed` with "Accept"
- [x] Server: `POST /api/v1/projects/:id/tasks/:taskId/status` (`{ to, reason? }`), owner only, behind the per-run token; the event log notes the action and the reason; live update to open pages
- [x] Task page: "Change status" (select + optional reason + button), the server's refusal shown as is; PL and EN texts, accessible names
- [x] Tests: core rules, endpoint (token, refusals, event log), e2e on example data and live — the live part is the endpoint test on a real server (`server.test.ts`); there is no live Playwright test for this form

## Definition of done (besides the common one)

- Test: `done` → `repair` → `todo` on a live server changes the task file, frees the claim on `todo`, and the event log has both changes with the reason
- Sabotage: the "needs an author" rule and the token → tests fail

## Log (author)

Branch `feat/owner-status-change`, worktree `C:\dev\CooperationAI-wt\CA-44`, base `737bb0f`.

### Decisions
- A new owner action **`set_status`** in the core state machine (`packages/core/src/tasks/state-machine.ts`), so the page, the server and any later CLI use one rule set:
  - settable statuses: `todo`, `in_progress`, `review`, `repair`, `done` (`SETTABLE_STATUSES`). `blocked` stays with "Block" (it needs a reason), `proposed` with "Accept";
  - refused for merged tasks, epics, the current status, and for agents (owner only);
  - `in_progress`, `review` and `repair` need an author, otherwise the task would be "being written" by nobody;
  - back to **`todo` frees the task** (author and reviewer cleared, as "release"), so it is ready again and not held by a claim;
  - leaving `blocked` clears `blocked_reason`;
  - `done` is allowed without a review: the owner decides. The change is in the event log, with the reason when one is given.
- Server: `POST /api/v1/projects/:id/tasks/:taskId/status` (`{ to, reason? }`, `to` validated against `SETTABLE_STATUSES`), through `performAction` as owner. It goes through the global per-run token check, and open pages get `task_changed`. The event log note is `set_status: <reason>`, or `set_status` without one.
- Task page: a "Change status" form among the owner actions (select without the current status, optional reason, button). The server's refusal is shown as is. Not shown for merged tasks and epics. PL and EN texts.
- The example-data mock applies the same few rules by hand: its tasks are not core `Task` objects. The real rules are tested in the core and on the server.

### Tests
- `state-machine.test.ts`:
  - `set_status` added to the table test (every status × allowed/refused, wrong actor, merged task);
  - a new `set_status (owner, CA-44)` block: `todo` frees the task, other statuses keep the holders and clear a block reason, an author is needed for `in_progress`/`review`/`repair` (but not for `done`), refusals for the current status, `blocked`/`proposed`, epics and agents.
- `server.test.ts` `owner status change (CA-44)`, on a live server with a temporary project:
  - no token → 401, file unchanged;
  - `review` on a task without an author → 409 with the reason;
  - `blocked` → 400;
  - `done` → `repair` with a reason, then `repair` → `todo`: the file changes, the author is kept for `repair`, and author and reviewer are cleared on `todo`;
  - `events.jsonl` has both changes, the first with `set_status: tests fail on Linux`.
- e2e `task-status.spec.ts` (example data): CA-03 to repair with a reason, then todo (the author disappears from the page), Polish labels; CA-05 to review is refused with the message.

### Sabotage proofs (each restored, `cmp` identical)
1. The "needs an author" rule disabled → `needs an author for in_progress, review and repair` and the endpoint test fail.
2. A hole in the token check for `…/status` → the endpoint test fails (no 401).
3. `todo` keeps the claim → `back to todo frees the task, as release does` and the endpoint test fail.
4. The reason not written to the event log → the endpoint test fails.

### Local checks
`pnpm check` in the worktree: exit 0. lint ✔, format ✔, typecheck ✔, vitest 46 files / 1067 tests ✔, build ✔, Playwright 41/41 in 27.0 s.

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (antigravity, gemini)

Verdict: **done**. Reviewed `git diff main...HEAD` (commit `6758fc4`, 13 files) against Scope, Definition of done, and `AGENTS.md`.

- Core `set_status` in `packages/core/src/tasks/state-machine.ts` is clean and consistent with the rest of the state machine: rejects merged tasks, epics, agents, same status, non-settable statuses (`blocked`/`proposed`), and `in_progress`/`review`/`repair` without an author; clears `blocked_reason` when leaving `blocked` and clears author/reviewer claims when returning to `todo`.
- Server route `POST /api/v1/projects/:id/tasks/:taskId/status` validates `to` against `SETTABLE_STATUSES` and `reason` (max 500 chars), sits behind the global per-run token hook, logs `set_status: <reason>` (or `set_status`) to `events.jsonl`, and broadcasts `task_changed`.
- Task page form in `packages/web/src/task/TaskPage.tsx` hides itself on merged tasks and epics, excludes the current status from options, provides accessible labels in EN and PL, and displays server refusals verbatim.
- **Checks (in `C:\dev\CooperationAI-wt\CA-44`):** full `pnpm check` (`E2E_PORT=4344`) exited 0 — lint, format:check, typecheck, vitest 46/46 files / 1067 tests, build + `bundle:web`, Playwright E2E **41/41** in 22.5 s.
- **Sabotage repeated:** disabled the "needs an author" check in `packages/core/src/tasks/state-machine.ts:155` → both `state-machine.test.ts > needs an author for in_progress, review and repair` and `server.test.ts > owner status change (CA-44)` failed (`SABOTAGE_EXIT=1`); restored via `git checkout --`, `git status --short` clean.
- No blocking findings.
