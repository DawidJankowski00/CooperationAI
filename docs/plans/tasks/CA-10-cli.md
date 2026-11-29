---
id: CA-10
title: CLI: coop serve, board, progress and the agent workflow
area: CLI and connect
kind: task
parent:
origin: owner
status: todo
assignee:
author:
author_family:
reviewer:
reviewer_family:
depends_on: [CA-02, CA-03, CA-04]
blocked_by: []
files: [packages/cli/src/**]
estimate: 1d
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# CA-10 — CLI: coop serve, board, progress and the agent workflow

Plan: [00-main-plan.md](../00-main-plan.md) §6. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

The `coop` command for the owner and for agents without MCP.

## Scope

- [ ] `coop serve [--open]`, `coop board [--mine]`, `coop progress` (writes PROGRESS.md and the self-refreshing PROGRESS.html)
- [ ] `coop take / submit / review / repair / ask`, `coop task new`
- [ ] `--json` output for scripts, clear errors and exit codes
- [ ] Works in Windows PowerShell, cmd and bash

## Definition of done (besides the common one)

- End-to-end test: take → submit → review → done on a temp git repository
- PROGRESS.html of a fixture matches a snapshot

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
