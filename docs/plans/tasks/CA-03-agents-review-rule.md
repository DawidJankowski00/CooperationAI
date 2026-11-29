---
id: CA-03
title: Core: agents, model families, claims and the review rule
area: Core
kind: task
parent:
origin: owner
status: todo
assignee:
author:
author_family:
reviewer:
reviewer_family:
depends_on: [CA-01]
blocked_by: []
files: [packages/core/src/agents/**]
estimate: 1d
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# CA-03 — Core: agents, model families, claims and the review rule

Plan: [00-main-plan.md](../00-main-plan.md) §4.3. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

Know who an agent is, what it holds, and refuse a review by the author's own model family.

## Scope

- [ ] Agent identity: id, tool, family, model, session; declared at hello
- [ ] Claims with leases, renewal, *stale* after 30 min, release by the owner
- [ ] One task per agent at a time; `assignee` reservation honoured
- [ ] Review rule: reviewer family ≠ author family, also across tools (Claude in Antigravity vs Claude Code)
- [ ] "Who is doing what" summary for the page

## Definition of done (besides the common one)

- Tests: Claude Code author + Antigravity running Claude is refused; Antigravity running Gemini is accepted
- Sabotage: removing the family check makes the test fail

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
