---
id: CA-31
title: Phase 2: auto-dispatch
area: Phase 2 — automation
kind: task
parent:
origin: owner
status: in_progress
assignee:
author: claude-code
author_family: claude
reviewer:
reviewer_family:
depends_on: [CA-30]
blocked_by: []
files: [packages/server/src/dispatch/**]
estimate: 1.5d
branch: feat/auto-dispatch
worktree: C:\dev\CooperationAI-wt\CA-31
round: 0
merged:
issue:
blocked_reason:
---

# CA-31 — Phase 2: auto-dispatch

Plan: [00-main-plan.md](../00-main-plan.md) §13. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

Ready tasks and reviews start by themselves when a matching agent is free (off by default).

## Scope

- [ ] Pick tasks by step, files and family rule
- [ ] Start a reviewer of another family when a task goes to review
- [ ] Pause / resume; never more than one task per agent

## Definition of done (besides the common one)

- Simulation test with fake agents runs a small plan to 100 %

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
