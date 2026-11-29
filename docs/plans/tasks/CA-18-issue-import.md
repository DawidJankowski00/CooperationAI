---
id: CA-18
title: GitHub issues: import as tasks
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
depends_on: [CA-05, CA-07]
blocked_by: []
files: [packages/core/src/github/**, packages/web/src/issues/**]
estimate: 1.5d
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# CA-18 — GitHub issues: import as tasks

Plan: [00-main-plan.md](../00-main-plan.md) §11. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

Labelled issues become tasks in one click (or automatically).

## Scope

- [ ] Read through `gh` (owner's login), label filter (default `coop`)
- [ ] Issues page with import / import all, task ↔ issue link
- [ ] Issue body stored as untrusted goal; `origin: issue:<n>`
- [ ] Optional periodic import (off by default)

## Definition of done (besides the common one)

- Tests with a fake `gh` on PATH
- Importing the same issue twice creates one task

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
