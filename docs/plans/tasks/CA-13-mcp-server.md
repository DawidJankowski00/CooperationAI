---
id: CA-13
title: MCP server: the workflow and planning tools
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
depends_on: [CA-02, CA-03, CA-04]
blocked_by: []
files: [packages/mcp/**]
estimate: 1.5d
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# CA-13 — MCP server: the workflow and planning tools

Plan: [00-main-plan.md](../00-main-plan.md) §7, §4.5. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

Agents take, submit, review and create tasks through MCP tools that enforce the rules.

## Scope

- [ ] stdio server (`coop mcp`) with the tools of §7
- [ ] `coop_plan` validates a whole plan (ids, cycles, sizing) before writing
- [ ] `coop_create_task` refuses tasks above 2 d, without files, scope items or definition of done
- [ ] Untrusted content returned in marked fields
- [ ] Leases renewed by every call

## Definition of done (besides the common one)

- Integration tests with the MCP SDK client over stdio
- Sabotage: removing the sizing check lets a 5 d task through and a test fails

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
