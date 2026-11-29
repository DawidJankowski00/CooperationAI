---
id: CA-09
title: Web app: task page and Dispatch with prompts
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
depends_on: [CA-07, CA-12]
blocked_by: []
files: [packages/web/src/task/**, packages/web/src/dispatch/**]
estimate: 1.5d
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# CA-09 — Web app: task page and Dispatch with prompts

Plan: [00-main-plan.md](../00-main-plan.md) §5.4–5.5. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

Hand tasks to agents from the page and give each a ready prompt.

## Scope

- [ ] Task page: front matter, rendered body, log, review rounds, history
- [ ] Actions allowed by the rules only: assign, reserve reviewer family, release stale claim, block, accept proposed
- [ ] Dispatch: ready tasks × free agents, warnings for file overlaps and the family rule
- [ ] Prompt per agent and role (author / reviewer / repair) in the owner's language, copy button
- [ ] Create and edit a task by hand

## Definition of done (besides the common one)

- Playwright: assigning a task to the author's family as reviewer is refused with a clear message
- Prompt snapshot tests per adapter

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
