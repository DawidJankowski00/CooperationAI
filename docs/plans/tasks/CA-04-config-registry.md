---
id: CA-04
title: Core: project config, machine registry and event log
area: Core
kind: task
parent:
origin: owner
status: todo
assignee:
author:
author_family:
reviewer:
reviewer_family:
depends_on: [CA-01]
blocked_by: []
files: [packages/core/src/config/**, packages/core/src/events/**]
estimate: 0.5d
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# CA-04 — Core: project config, machine registry and event log

Plan: [00-main-plan.md](../00-main-plan.md) §2, §4.3. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

One place for project settings, the list of connected projects on this machine, and the history of every change.

## Scope

- [ ] `.coop/config.json` schema with defaults (prefix, tasks folder, areas, checks, review policy, approval of agent tasks, issue options, trusted skill sources)
- [ ] Registry in `%APPDATA%\CooperationAI\projects.json` (XDG path elsewhere), tolerant to moved or deleted projects
- [ ] `.coop/events.jsonl` append-only writer and reader
- [ ] Owner questions (`plan.md` §Questions with `Answer:` lines) parser

## Definition of done (besides the common one)

- Tests never touch the real `%APPDATA%` (env override), proven by a test that fails when the override is ignored

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
