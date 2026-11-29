---
id: CA-02
title: Core: dependency graph, READY, steps and progress
area: Core
kind: task
parent:
origin: owner
status: todo
assignee:
author:
author_family:
reviewer:
reviewer_family:
depends_on: [CA-01]
blocked_by: []
files: [packages/core/src/graph/**, packages/core/src/progress/**]
estimate: 1d
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# CA-02 — Core: dependency graph, READY, steps and progress

Plan: [00-main-plan.md](../00-main-plan.md) §4.4. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

Compute from a set of tasks everything the board and the progress page show.

## Scope

- [ ] READY: `todo`, all dependencies merged, no open owner question
- [ ] Cycle and missing-dependency detection with a clear message
- [ ] Steps (layers) of the queue and the critical path
- [ ] File-overlap detection between tasks (glob patterns)
- [ ] Progress by estimate, by area and per epic; checklist counts (3/5)

## Definition of done (besides the common one)

- Unit tests on fixtures incl. a cycle, a missing dependency and an epic
- The numbers for the JustMakeAwsomeCv fixtures match its PROGRESS.md (100 %, 36.3 d)

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
