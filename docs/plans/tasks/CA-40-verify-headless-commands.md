---
id: CA-40
title: Verify the headless agent commands with the real CLIs
area: Agents
kind: task
parent:
origin: agent:claude-code
status: in_progress
assignee:
author: claude-code
author_family: claude
reviewer:
reviewer_family:
depends_on: [CA-30]
blocked_by: []
files: [packages/adapters/src/run/**, packages/server/src/runs/**]
estimate: 0.5d
branch: fix/verify-headless-commands
worktree: C:\dev\CooperationAI-wt\CA-40
round: 0
merged:
issue:
blocked_reason:
---

# CA-40 — Verify the headless agent commands with the real CLIs

Plan: [00-main-plan.md](../00-main-plan.md) §13. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

"Start" from the page works with every agent it offers. From the review of CA-30 (round 2, point 3): CA-30 sends the prompt on stdin and calls `claude -p`, `gemini -p`, `codex exec -`, `opencode run`, `agy -p`. The docs confirm stdin for `claude -p` and `codex exec -`. For `gemini -p` and `agy -p` the docs show the prompt as the flag's value. For `agy` there are public reports of hangs and missing output when stdout is not a terminal.

## Scope

- [ ] For each CLI, link the doc that shows how it reads a prompt from stdin, or change the command (e.g. `gemini` with stdin and no `-p`; a short fixed `-p` text plus the prompt on stdin)
- [ ] Try each installed CLI once by hand on a scratch repository with a one-line prompt sent the way `RunManager` sends it (piped stdin and stdout); write the version and result in the log
- [ ] An agent whose command is not confirmed is not offered in "Start" (a clear reason in the UI), until it is
- [ ] The command comment in `command.ts` lists the doc link per adapter

## Definition of done (besides the common one)

- The log has, per adapter, the doc link and the hand-test result (or "not installed, so not offered")
- Test: an adapter marked unconfirmed is refused by the start endpoint with that reason; sabotage → the test fails

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
