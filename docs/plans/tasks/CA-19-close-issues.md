---
id: CA-19
title: GitHub issues: comment and close after merge
area: GitHub
kind: task
parent:
origin: owner
status: todo
assignee:
author:
author_family:
reviewer:
reviewer_family:
depends_on: [CA-18, CA-20]
blocked_by: []
files: [packages/core/src/github/**]
estimate: 0.5d
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# CA-19 — GitHub issues: comment and close after merge

Plan: [00-main-plan.md](../00-main-plan.md) §11. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

The issue is closed with a link to the merge when its task is merged.

## Scope

- [ ] Comment with sha and link, then close (setting, on by default)
- [ ] Idempotent; failures shown under "your move", retried on the next run

## Definition of done (besides the common one)

- Tests with a fake `gh`: one comment and one close, also after two runs

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
