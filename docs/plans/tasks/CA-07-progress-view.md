---
id: CA-07
title: Web app: Progress view with who is doing what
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
depends_on: [CA-05, CA-06]
blocked_by: []
files: [packages/web/src/progress/**]
estimate: 1.5d
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# CA-07 — Web app: Progress view with who is doing what

Plan: [00-main-plan.md](../00-main-plan.md) §5.2. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

The main view: like today's PROGRESS.html, but live and with the agents on top.

## Scope

- [ ] Agent cards on top: writing / reviewing / free / stale, with time
- [ ] Big progress bar and counts by status
- [ ] "Your move": questions, tasks to merge, blocked, invalid files, new tasks from agents, proposals
- [ ] Queue by steps with status chips, dependencies, estimate, checklist count; epics with their own bar
- [ ] Progress by area and notes; live updates through SSE

## Definition of done (besides the common one)

- Playwright on a fixture project: changing a task file on disk updates the page without reload
- Screenshot of the view in the log (both themes)

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
