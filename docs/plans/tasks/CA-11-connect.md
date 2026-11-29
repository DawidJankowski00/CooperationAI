---
id: CA-11
title: Connect: coop connect for a path or a git URL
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
depends_on: [CA-04, CA-10]
blocked_by: []
files: [packages/cli/src/connect/**, packages/core/src/detect/**]
estimate: 1.5d
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# CA-11 — Connect: coop connect for a path or a git URL

Plan: [00-main-plan.md](../00-main-plan.md) §9.1. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

Connect any new or existing repository in one command, safely and repeatably.

## Scope

- [ ] Git root detection; clone a URL into a confirmed folder; `git init` on request
- [ ] `.coop/` scaffold and `.git/info/exclude` entries (never `.gitignore`)
- [ ] Registry entry; stack detection (package files, project files, Docker, CI)
- [ ] Detection of installed agent tools (via adapters' detect, stubbed until CA-14)
- [ ] Report of created / changed / skipped; second run changes nothing

## Definition of done (besides the common one)

- Tests on: empty folder, existing repo with CLAUDE.md, repo without git, URL clone (local bare repo)
- Idempotency test: two runs, identical tree

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
