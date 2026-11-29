---
id: CA-20
title: Merge from the page
area: Server
kind: task
parent:
origin: owner
status: todo
assignee:
author:
author_family:
reviewer:
reviewer_family:
depends_on: [CA-09, CA-12]
blocked_by: []
files: [packages/core/src/merge/**, packages/web/src/task/**]
estimate: 1d
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# CA-20 — Merge from the page

Plan: [00-main-plan.md](../00-main-plan.md) §4.3 rule 6. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

The owner merges accepted tasks in dependency order with one click.

## Scope

- [ ] Merge only `done` tasks whose dependencies are merged
- [ ] Run the project's checks on the merge result (temporary worktree) before `git merge --no-ff`
- [ ] Fill `merged:`, remove the worktree, log the event
- [ ] Clear output when checks fail; nothing merged

## Definition of done (besides the common one)

- End-to-end test on a temp repository incl. a failing check that blocks the merge

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
