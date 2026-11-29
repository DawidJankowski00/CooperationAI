---
id: CA-14
title: Agent adapters: Claude Code, Gemini CLI, Antigravity, Codex, OpenCode
area: MCP and agents
kind: task
parent:
origin: owner
status: todo
assignee:
author:
author_family:
reviewer:
reviewer_family:
depends_on: [CA-12, CA-13]
blocked_by: []
files: [packages/adapters/**]
estimate: 2d
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# CA-14 — Agent adapters: Claude Code, Gemini CLI, Antigravity, Codex, OpenCode

Plan: [00-main-plan.md](../00-main-plan.md) §8, §9.3. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

One adapter per tool that knows its files, folders, MCP config and how rules are loaded.

## Scope

- [ ] Detection, default family, instruction file, project and user skill folders, MCP config writer per tool
- [ ] Paths verified against each tool's official documentation (links in the log)
- [ ] Optional Claude Code `SessionStart` hook with `coop board --mine --brief`
- [ ] Antigravity `.agents/rules/coop.md` copy of the short rules
- [ ] `coop doctor`: what each adapter expects and what it found

## Definition of done (besides the common one)

- Fixture tests per adapter (config merged, never overwritten)
- Manual check per installed tool in a fresh session: the agent names the number of rules in `.coop/AGENTS.md` (owner runs the desktop apps)

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
