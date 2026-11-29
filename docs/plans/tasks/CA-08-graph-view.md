---
id: CA-08
title: Web app: dependency graph
area: Web app
kind: task
parent:
origin: owner
status: todo
assignee:
author:
author_family:
reviewer:
reviewer_family:
depends_on: [CA-07]
blocked_by: []
files: [packages/web/src/graph/**]
estimate: 1d
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# CA-08 — Web app: dependency graph

Plan: [00-main-plan.md](../00-main-plan.md) §5.3. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

See at a glance what blocks what.

## Scope

- [ ] Layered left-to-right layout (elkjs or dagre), coloured by status
- [ ] Critical path highlighted, epics as groups
- [ ] Click opens the task; zoom and pan; readable with 60+ tasks

## Definition of done (besides the common one)

- Playwright: the JustMakeAwsomeCv fixture renders all 40 tasks without overlap (snapshot)

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
