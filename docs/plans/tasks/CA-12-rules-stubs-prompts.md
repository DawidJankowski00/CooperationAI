---
id: CA-12
title: Rules file, instruction stubs, worktrees and prompts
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
depends_on: [CA-11]
blocked_by: []
files: [packages/core/src/templates/**, packages/cli/src/worktree/**]
estimate: 1.5d
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# CA-12 — Rules file, instruction stubs, worktrees and prompts

Plan: [00-main-plan.md](../00-main-plan.md) §9.3, §4.5. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

Every agent finds and loads the same rules automatically, also inside task worktrees.

## Scope

- [ ] `.coop/AGENTS.md` template: roles, statuses, review rule, task creation and sizing (§4.5), log and review format, untrusted content
- [ ] Root stubs created or managed block appended (CLAUDE.md `@import`, GEMINI.md `@import`, AGENTS.md pointer); owner text never changed
- [ ] `coop worktree <id>`: worktree on a new branch with stubs pointing to the main checkout
- [ ] Role prompt templates (author, reviewer, repair) PL/EN
- [ ] Rules version stamp returned by hello

## Definition of done (besides the common one)

- Tests: existing CLAUDE.md content is byte-identical outside the managed block
- A worktree created by the command has stubs with the absolute path and nothing shows in `git status`

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
