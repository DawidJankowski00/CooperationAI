---
id: CA-16
title: CooperationAI's own skills
area: Skills
kind: task
parent:
origin: owner
status: todo
assignee:
author:
author_family:
reviewer:
reviewer_family:
depends_on: [CA-14]
blocked_by: []
files: [skills/**, packages/adapters/src/skills/**]
estimate: 1d
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# CA-16 — CooperationAI's own skills

Plan: [00-main-plan.md](../00-main-plan.md) §10.1. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

The workflow, planning and skill-scout skills, installed into every tool's skills folder.

## Scope

- [ ] `coop-workflow`, `coop-plan` (sizing rules, epics, checklists of §4.5), `coop-skill-scout`
- [ ] One source, copied per adapter; version recorded in `.coop/skills.lock.json`
- [ ] Update on reconnect with a diff in the report

## Definition of done (besides the common one)

- Each skill passes the Agent Skills format check (name, description, folder layout)
- A test plan made by `coop-plan` on a sample goal passes the `coop_plan` validation

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
