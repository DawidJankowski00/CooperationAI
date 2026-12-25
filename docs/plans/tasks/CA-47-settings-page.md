---
id: CA-47
title: Settings page: default worktree location, all project settings in one place
area: Core, server, web app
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
files: [packages/core/src/config/**, packages/server/src/**, packages/web/**, docs/guides/**]
estimate: 1d
branch: feat/settings-page
worktree: C:\dev\CooperationAI-wt\CA-47
round: 0
merged:
issue:
blocked_reason:
---

# CA-47 — Settings page: default worktree location, all project settings in one place

Plan: [00-main-plan.md](../00-main-plan.md) §5. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

One Settings page for the computer and for the project, so Dispatch is only about handing out work.

## Scope

- [ ] Registry: a default folder for new worktrees for all projects; a project's own folder (CA-45) wins over it
- [ ] `coop worktree` and the worktree list use project → default → next to the repository
- [ ] Settings page, part "This computer": the default folder with its free space
- [ ] Settings page, part "This project": the worktree folder, parallel runs, permission flags, auto-dispatch agents, approval of agents' tasks, moved from Dispatch
- [ ] The list of worktrees with the remove buttons is on Settings too; Dispatch links to it

## Definition of done (besides the common one)

- A project without its own folder follows a changed default; one with its own folder does not

## Log (author)

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
