---
id: CA-29
title: coop worktree writes the agents' MCP configs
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
depends_on: [CA-28]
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

# CA-29 — coop worktree writes the agents' MCP configs

Plan: [00-main-plan.md](../00-main-plan.md) §8, §9.3. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

An agent opened in a task worktree has the `cooperationai` MCP server. `coop connect` writes the MCP configs (`.mcp.json`, `.codex/config.toml`, `.agents/mcp_config.json`, `.gemini/settings.json`, `opencode.json`) only in the main checkout, and they are excluded from git, so a worktree has none.

## Scope

- [ ] `coop worktree` calls `writeAgentConfigs(worktree, detected adapters)` (MCP entries; the Antigravity rules copy already exists there) after the stubs
- [ ] The files it creates go to the shared `.git/info/exclude`; `git status` in the worktree stays clean
- [ ] A config the branch itself tracks (e.g. a versioned `.mcp.json`) is merged as in connect, never overwritten
- [ ] The worktree report lists the configs

## Definition of done (besides the common one)

- Test: `coop connect` with a fake `claude` on PATH, then `coop worktree`: the worktree has `.mcp.json` with `cooperationai`, `git status --short` is empty, and `coop mcp` started from the worktree answers `coop_board` with the main checkout's tasks
- Sabotage: configs not written → the test fails

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
