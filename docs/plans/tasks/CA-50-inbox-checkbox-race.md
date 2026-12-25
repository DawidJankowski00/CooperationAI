---
id: CA-50
title: Inbox checkboxes jump back while saving, and their e2e test fails
area: Web app
kind: task
parent:
origin: agent:claude-code
status: in_progress
assignee:
author: claude-code
author_family: claude
reviewer:
reviewer_family:
depends_on: []
blocked_by: []
files: [packages/web/src/dispatch/InboxPanel.tsx, packages/web/e2e/plans.spec.ts]
estimate: 0.5d
branch: fix/inbox-checkboxes
worktree: C:\dev\CooperationAI-wt\CA-50
round: 0
merged:
issue:
blocked_reason:
---

# CA-50 — Inbox checkboxes jump back while saving, and their e2e test fails

Plan: [00-main-plan.md](../00-main-plan.md) §4.5. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

A checkbox on the inbox panel shows the new value at once, and goes back only when saving fails.

Found while checking CA-46: `plans.spec.ts:25` fails 6/6 when run alone, on `main` too ("Clicking the checkbox did not change its state"). `InboxPanel.tsx` shows the saved value until the server answers, so the box jumps back for a moment.

## Scope

- [ ] `InboxPanel.tsx`: both checkboxes show the chosen value while saving and return to the saved one on an error
- [ ] The same pattern checked in `AutoDispatchPanel.tsx`
- [ ] A test for the failed save

## Definition of done (besides the common one)

- `npx playwright test plans.spec.ts:25 --workers=1 --repeat-each=6` passes

## Log (author)

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
