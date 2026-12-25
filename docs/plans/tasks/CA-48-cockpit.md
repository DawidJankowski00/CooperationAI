---
id: CA-48
title: Cockpit: the project's first page with tasks and actions
area: Web app, server
kind: task
parent:
origin: owner
status: in_progress
assignee:
author: claude-code
author_family: claude
reviewer:
reviewer_family:
depends_on: [CA-46]
blocked_by: []
files: [packages/web/**, packages/server/src/**, packages/core/src/merge/**, docs/guides/**]
estimate: 1.5d
branch: feat/cockpit
worktree: C:\dev\CooperationAI-wt\CA-48
round: 0
merged:
issue:
blocked_reason:
---

# CA-48 — Cockpit: the project's first page with tasks and actions

Plan: [00-main-plan.md](../00-main-plan.md) §5. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

`/p/<project>/` opens a cockpit: what is in progress, what is next, and every action on a task without leaving the page.

## Scope

- [ ] `/p/<project>/` shows the cockpit (now it redirects to About); first item in the navigation
- [ ] A small panel with % completed
- [ ] Tasks in progress (writing, review, repair) and tasks waiting for the owner (to merge, blocked, proposed)
- [ ] The next few tasks in order, with "show all"
- [ ] A click on a task opens its actions in place: assign, start or copy the prompt, block, unblock, set status, merge — only the ones possible now
- [ ] "Run the checks now" in modes without tests: one run in the main checkout, with its output
- [ ] Live updates, keyboard use, PL and EN

## Definition of done (besides the common one)

- Every action proven by e2e against a live server on a temporary project

## Log (author)

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
