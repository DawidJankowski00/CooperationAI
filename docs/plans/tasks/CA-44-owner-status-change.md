---
id: CA-44
title: Owner changes a task's status from the browser
area: Web app
kind: task
parent:
origin: owner
status: in_progress
assignee:
author: claude-code
author_family: claude
reviewer:
reviewer_family:
depends_on: []
blocked_by: []
files: [packages/core/src/tasks/**, packages/core/src/agents/rules.ts, packages/server/src/server.ts, packages/server/src/project-store.ts, packages/web/src/task/**, packages/web/src/api/**, packages/web/src/i18n/**, packages/web/e2e/**]
estimate: 1d
branch: feat/owner-status-change
worktree: C:\dev\CooperationAI-wt\CA-44
round: 0
merged:
issue:
blocked_reason:
---

# CA-44 — Owner changes a task's status from the browser

Plan: [00-main-plan.md](../00-main-plan.md) §4.2 (statuses), §7 (task page). Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

The owner can set a task's status on its page in one step (e.g. back to `todo`, to `done`, to `repair`) instead of only through the step actions (accept, release, block/unblock, merge). The change follows the same rules as everywhere else and is written to the event log.

## Scope

- [ ] Core: owner action `set_status` (`todo`, `in_progress`, `review`, `repair`, `done`, optional reason). Refused for merged tasks, epics, the current status, and `in_progress`/`review`/`repair` without an author. Back to `todo` frees the task (author and reviewer cleared, as "release"); leaving `blocked` clears its reason. `blocked` stays with "Block" (needs a reason), `proposed` with "Accept"
- [ ] Server: `POST /api/v1/projects/:id/tasks/:taskId/status` (`{ to, reason? }`), owner only, behind the per-run token; the event log notes the action and the reason; live update to open pages
- [ ] Task page: "Change status" (select + optional reason + button), the server's refusal shown as is; PL and EN texts, accessible names
- [ ] Tests: core rules, endpoint (token, refusals, event log), e2e on example data and live

## Definition of done (besides the common one)

- Test: `done` → `repair` → `todo` on a live server changes the task file, frees the claim on `todo`, and the event log has both changes with the reason
- Sabotage: the "needs an author" rule and the token → tests fail

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
