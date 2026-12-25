---
id: CA-49
title: Desktop shortcut and a notice about a new version
area: CLI, server, web app
kind: task
parent:
origin: owner
status: in_progress
assignee:
author: claude-code
author_family: claude
reviewer:
reviewer_family:
depends_on: [CA-47, CA-48]
blocked_by: []
files: [packages/cli/src/**, packages/server/src/**, packages/web/**, docs/guides/**]
estimate: 1d
branch: feat/shortcut-and-updates
worktree: C:\dev\CooperationAI-wt\CA-49
round: 0
merged:
issue:
blocked_reason:
---

# CA-49 — Desktop shortcut and a notice about a new version

Plan: [00-main-plan.md](../00-main-plan.md) §9.1. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

The app opens with a double click, without a terminal, and says when there is a newer version.

## Scope

- [ ] `coop shortcut [--remove]`: a Windows desktop shortcut that starts the server in the background (or finds the running one) and opens the cockpit in its own window
- [ ] Stopping the server from the Settings page
- [ ] The Settings page shows the installed version and the newest one on npm; checked at most once a day, can be turned off, sends nothing about the user or the projects
- [ ] The commands to update, and which connected projects need `coop connect` (older rules file)
- [ ] `coop --version`

## Definition of done (besides the common one)

- Tests never create anything on the real desktop

## Log (author)

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
