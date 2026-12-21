---
id: CA-45
title: Owner chooses where worktrees are created, from the web app
area: Web app
kind: task
parent:
origin: owner
status: in_progress
assignee:
author: claude-code
author_family: claude
reviewer:
reviewer_family:
depends_on: []
blocked_by: []
files: [packages/core/src/config/**, packages/cli/src/worktree/**, packages/server/src/server.ts, packages/web/src/dispatch/**, packages/web/src/api/**, packages/web/src/i18n/**, packages/web/e2e/**, docs/guides/**]
estimate: 1d
branch: feat/worktree-location
worktree: C:\dev\CooperationAI-wt\CA-45
round: 0
merged:
issue:
blocked_reason:
---

# CA-45 — Owner chooses where worktrees are created, from the web app

Plan: [00-main-plan.md](../00-main-plan.md) §9.3 (worktrees). Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

Worktrees always go next to the repository (`<repo>-wt/<id>`), so they fill the disk the repository is on. The owner can choose another folder (e.g. on another drive) for a project on the page, and `coop worktree` uses it for every new worktree.

## Scope

- [ ] Core: the folder is kept per project in the **machine registry** (`projects.json`), not in `.coop/config.json`: a disk path is different on every computer. Worktrees go to `<folder>/<repo>-wt/<id>`; no folder = next to the repository, as today
- [ ] Refused with a clear reason: a relative path, a folder inside the project, a path that is a file, a folder that cannot be created or written
- [ ] `coop worktree` uses it; existing worktrees stay where they are and keep working (their path is in the task file)
- [ ] Server: read and set it (token), with the free space of the chosen and the default disk
- [ ] Web: a "Worktree location" setting on Dispatch with the resulting path, the free space and "Use the default"; PL and EN texts; the guides mention it

## Definition of done (besides the common one)

- Test: set the folder through the API, run `coop worktree` → the worktree is there, the task file has that path, and merging removes it
- Sabotage: the "inside the project" rule and the lookup in `coop worktree` → tests fail

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
