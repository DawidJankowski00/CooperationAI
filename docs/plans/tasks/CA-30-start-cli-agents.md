---
id: CA-30
title: Phase 2: start and stop CLI agents from the page
area: Phase 2 — automation
kind: task
parent:
origin: owner
status: todo
assignee:
author:
author_family:
reviewer:
reviewer_family:
depends_on: [CA-14, CA-09]
blocked_by: [Q6]
files: [packages/server/src/runs/**, packages/adapters/src/run/**]
estimate: 2d
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# CA-30 — Phase 2: start and stop CLI agents from the page

Plan: [00-main-plan.md](../00-main-plan.md) §13. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

Dispatch gets a Start button for CLI agents.

## Scope

- [ ] Headless command per adapter (`claude -p`, `gemini -p`, `codex exec`, `opencode run`, Antigravity CLI) in the task worktree with the role prompt
- [ ] Live output on the task page, kept in `.coop/runs/`
- [ ] Stop ends the process tree (own PIDs only)
- [ ] Permission flags per agent chosen by the owner, none by default
- [ ] Limit of parallel runs

## Definition of done (besides the common one)

- Tests with a fake agent executable
- Stop leaves no child process (test)

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
