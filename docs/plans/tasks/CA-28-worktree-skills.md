---
id: CA-28
title: coop worktree installs the own skills
area: CLI and connect
kind: task
parent:
origin: agent:claude-code
status: todo
assignee:
author:
author_family:
reviewer:
reviewer_family:
depends_on: [CA-27]
blocked_by: []
files: [packages/cli/src/worktree/**]
estimate: 0.5d
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# CA-28 — coop worktree installs the own skills

Plan: [00-main-plan.md](../00-main-plan.md) §9.3, §10.1. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

Agents working in a task worktree see CooperationAI's own skills there too: the skill folders are local (excluded from git), so `coop connect` installs them only in the main checkout (CA-27), and a worktree next to the repository has none.

## Scope

- [ ] `coop worktree` calls `installOwnSkills(worktree, detected adapters)` after the stubs and the rules copy
- [ ] The created skill folders are excluded from git (shared `.git/info/exclude`), so `git status` in the worktree stays clean
- [ ] The worktree report lists the installed skills
- [ ] No tool detected → nothing installed, and the report says so

## Definition of done (besides the common one)

- Test: `coop connect` with a fake `claude` on PATH, then `coop worktree`: the worktree has `.claude/skills/coop-workflow/SKILL.md` and `git status --short` in it is empty
- Sabotage: skills not installed → the test fails

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
