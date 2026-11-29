---
id: CA-27
title: coop connect installs the own skills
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
depends_on: [CA-16, CA-26]
blocked_by: []
files: [packages/cli/src/connect/**]
estimate: 0.5d
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# CA-27 — coop connect installs the own skills

Plan: [00-main-plan.md](../00-main-plan.md) §9.1 (step 6), §10.1. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

`coop connect` (first time and again) puts CooperationAI's own skills into the detected tools' skills folders with `installOwnSkills` from `@cooperationai/adapters` (CA-16), and the report shows what was installed, updated (with the diff) or kept.

## Scope

- [ ] `coop connect` in the main checkout calls `installOwnSkills(root, detected adapters)` after the agent configs (CA-26)
- [ ] The created skill folders go to `.git/info/exclude` (`report.excludes`); `.coop/skills.lock.json` stays under the excluded `.coop/`
- [ ] The connect report lists created / updated (diff indented, from `formatSkillsReport`) / kept skills; `--json` includes them
- [ ] No tool detected → no skills installed, and the report says so

## Definition of done (besides the common one)

- Connect on a fixture twice: the second run installs nothing and reports every skill as up to date
- A fixture with a hand-edited `.claude/skills/coop-plan/SKILL.md`: kept byte for byte, reported as kept

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
