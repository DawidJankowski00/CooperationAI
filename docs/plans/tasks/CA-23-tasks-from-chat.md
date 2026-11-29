---
id: CA-23
title: Plans and tasks created from the chat
area: MCP and agents
kind: task
parent:
origin: owner
status: todo
assignee:
author:
author_family:
reviewer:
reviewer_family:
depends_on: [CA-13, CA-16, CA-09]
blocked_by: []
files: [packages/core/src/planning/**, packages/web/src/dispatch/**, skills/coop-plan/**]
estimate: 1.5d
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# CA-23 — Plans and tasks created from the chat

Plan: [00-main-plan.md](../00-main-plan.md) §4.5. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

An agent drafts the first plan of a project or a feature plan, and adds tasks it finds during work, all following the sizing rules.

## Scope

- [ ] Start-of-project flow: connect → "draft the plan?" → `coop_plan` → page shows the proposals to accept (approval on for the first plan)
- [ ] New-feature flow: "plan feature X" adds an epic with subtasks to an existing plan
- [ ] Work found during a task: new task with `origin: agent:<id>`, linked in the author's log
- [ ] Accept / edit / reject on the page, one by one or all; "new from agent" under your move
- [ ] Setting "tasks created by agents need my approval"

## Definition of done (besides the common one)

- End-to-end: a sample goal produces epics and tasks of 0.5–1.5 d with checklists, no cycles
- A task above 2 d is refused with "split it" (test + sabotage)

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
