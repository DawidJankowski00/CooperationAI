---
id: CA-15
title: Connect by one sentence in a chat (coop setup)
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
depends_on: [CA-11, CA-14]
blocked_by: []
files: [packages/cli/src/setup/**, skills/coop-connect/**]
estimate: 1d
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# CA-15 — Connect by one sentence in a chat (coop setup)

Plan: [00-main-plan.md](../00-main-plan.md) §9.2. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

"Podłącz CooperationAI do tego projektu" works in every detected agent tool.

## Scope

- [ ] `coop setup` installs the global `coop-connect` skill per tool and optionally the global MCP entry
- [ ] Skill description triggers on PL and EN phrasings, with a path, a URL or "this project"
- [ ] The skill runs connect, shows the report, then offers to draft the plan (CA-23)
- [ ] `coop setup --remove` undoes it

## Definition of done (besides the common one)

- Checked by the owner in Claude Code, Antigravity and Codex: result in the log
- Setup run twice changes nothing

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
