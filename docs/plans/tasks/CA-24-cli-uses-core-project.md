---
id: CA-24
title: CLI uses the core project module, and coop mcp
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
depends_on: [CA-10, CA-13]
blocked_by: []
files: [packages/cli/src/**]
estimate: 0.5d
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# CA-24 — CLI uses the core project module, and coop mcp

Plan: [00-main-plan.md](../00-main-plan.md) §6, §7. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

One implementation of project loading, the workflow step and task creation: CA-13 moved them into `@cooperationai/core` (`project/`) while CA-10 (written at the same time) still has its own copies in the CLI.

## Scope

- [ ] `packages/cli` uses `openProject`, `loadProjectState`, `applyAction`, `createTasks`, `addQuestions`, `sizingProblems` from the core; its own `project.ts`, `workflow.ts` and `authoring.ts` copies are removed (`CoopError` kinds map to the exit codes)
- [ ] `coop task new --as <agent>` follows the same rules as `coop_create_task` (definition of done required too)
- [ ] `coop mcp [--project]` starts the MCP server of `@cooperationai/mcp` over stdio
- [ ] From a task worktree the CLI gets the main checkout as a Windows path (the `C:/…` bug fixed in the core by CA-13)
- [ ] Gemini's CA-11 nits: `coop connect --into <existing file>` gives a clean refusal instead of `ENOTDIR`; the "already registered" check compares paths case-insensitively only on Windows (as `registerProject` does)
- [ ] Gemini's CA-12 nits: `coop worktree` on a detached HEAD without `--base` gives a clean refusal; `rolePrompt` writes the rules path with forward slashes (as `coop worktree` does)

## Definition of done (besides the common one)

- All CLI tests of CA-10 pass unchanged (except the agent-created task now needs a definition of done)
- No second copy of project loading, the workflow step or task creation in `packages/cli`
- `coop mcp` answers an MCP `initialize` over stdio (test with the SDK client)

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
