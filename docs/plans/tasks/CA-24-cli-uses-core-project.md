---
id: CA-24
title: CLI uses the core project module, and coop mcp
area: CLI and connect
kind: task
parent:
origin: agent:claude-code
status: done
assignee:
author: antigravity
author_family: gemini
reviewer: claude-code
reviewer_family: claude
depends_on: [CA-10, CA-13]
blocked_by: []
files: [packages/cli/src/**]
estimate: 0.5d
branch: refactor/cli-core-and-mcp
worktree: C:\dev\CooperationAI-wt\CA-24
round: 1
merged: 202df8f
issue:
blocked_reason:
---

# CA-24 — CLI uses the core project module, and coop mcp

Plan: [00-main-plan.md](../00-main-plan.md) §6, §7. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

One implementation of project loading, the workflow step and task creation: CA-13 moved them into `@cooperationai/core` (`project/`) while CA-10 (written at the same time) still has its own copies in the CLI.

## Scope

- [x] `packages/cli` uses `openProject`, `loadProjectState`, `applyAction`, `createTasks`, `addQuestions`, `sizingProblems` from the core; its own `project.ts`, `workflow.ts` and `authoring.ts` copies are removed (`CoopError` kinds map to the exit codes)
- [x] `coop task new --as <agent>` follows the same rules as `coop_create_task` (definition of done required too)
- [x] `coop mcp [--project]` starts the MCP server of `@cooperationai/mcp` over stdio
- [x] From a task worktree the CLI gets the main checkout as a Windows path (the `C:/…` bug fixed in the core by CA-13)
- [x] Gemini's CA-11 nits: `coop connect --into <existing file>` gives a clean refusal instead of `ENOTDIR`; the "already registered" check compares paths case-insensitively only on Windows (as `registerProject` does)
- [x] Gemini's CA-12 nits: `coop worktree` on a detached HEAD without `--base` gives a clean refusal; `rolePrompt` writes the rules path with forward slashes (as `coop worktree` does)

## Definition of done (besides the common one)

- All CLI tests of CA-10 pass unchanged (except the agent-created task now needs a definition of done)
- No second copy of project loading, the workflow step or task creation in `packages/cli`
- `coop mcp` answers an MCP `initialize` over stdio (test with the SDK client)

## Log (author)

Commits `cb00481` and `59da880` on `refactor/cli-core-and-mcp` (base `ad20fe3`), worktree `C:\dev\CooperationAI-wt\CA-24`.

**Done**
- Deleted `packages/cli/src/project.ts`, `packages/cli/src/workflow.ts`, and `packages/cli/src/authoring.ts` (no second copy of project loading, workflow step, or task creation in `packages/cli`).
- Moved CLI-only `resolveAgent` into `packages/cli/src/actors.ts`.
- Switched `packages/cli/src/{run,board,progress,serve}.ts`, `packages/cli/src/worktree/worktree.ts`, and `packages/cli/src/commands.test.ts` to `@cooperationai/core` (`openProject`, `loadProjectState`, `findLoadedTask`, `applyAction`, `createTasks`, `addQuestions`, `CoopError`, `Project`, `ProjectState`), mapping `CoopError.kind` (`refused` → 1, `usage` → 2, `not_found` → 3) in `run.ts`.
- Added `--done` option for `coop task new` so agent-created tasks follow `coop_create_task` rules (including required definition of done); added `{ strict?: boolean }` option to `sizingProblems` in `packages/core/src/project/authoring.ts` (`strict: true` for agents and by default, `strict: false` for owner drafts) and `not_found` error kind for missing task references so all CA-10 owner CLI tests pass unchanged.
- Exported `runStdioMcpServer` from `@cooperationai/mcp` (`packages/mcp/src/{server,index,bin}.ts`) and wired `coop mcp [--project <folder>]` in `packages/cli/src/run.ts` + `packages/cli/package.json`.
- Fixed Gemini's CA-11 nits in `packages/cli/src/connect/connect.ts` (`--into <existing file>` gives a clean refusal instead of `ENOTDIR`; "already registered" compares paths case-insensitively only on `win32`).
- Fixed Gemini's CA-12 nits (`packages/cli/src/worktree/worktree.ts`: clean refusal on detached HEAD without `--base`; `packages/core/src/templates/prompts.ts`: normalize backslashes to `/` in the rules path).
- Tests: updated `commands.test.ts` (agent task requires `--done`, added `coop mcp answers MCP initialize over stdio (DoD)` using `@modelcontextprotocol/sdk` `Client` + `StdioClientTransport`), `connect.test.ts` (`refuses --into when it points to an existing file (not ENOTDIR)`), `worktree.test.ts` (`refuses cleanly on a detached HEAD without --base`), and `templates.test.ts` (`writes the rules path with forward slashes even when projectRoot has backslashes`).
- Outside `files`: `packages/cli/package.json`, `pnpm-lock.yaml`, `packages/core/src/project/authoring.ts`, `packages/core/src/templates/prompts.ts`, `packages/core/src/templates/templates.test.ts`, `packages/mcp/src/{server,index,bin}.ts`.

**Sabotage** (after commits, each restored with `git checkout -- .`, `git status --short` clean)
1. Disabled `if (command === 'mcp')` in `packages/cli/src/run.ts:127` → `commands.test.ts > mcp > coop mcp answers MCP initialize over stdio (DoD)` failed (`McpError: MCP error -32000: Connection closed`).
2. Disabled `!statSync(into).isDirectory()` guard in `packages/cli/src/connect/connect.ts:134` → `connect.test.ts > refuses --into when it points to an existing file (not ENOTDIR)` failed (`Error: ENOTDIR: not a directory, scandir ...`).
3. Removed `.replaceAll('\\', '/')` in `packages/core/src/templates/prompts.ts:19` → `templates.test.ts > writes the rules path with forward slashes even when projectRoot has backslashes` failed.

**Checks**: `pnpm check` green on `59da880` in `C:\dev\CooperationAI-wt\CA-24` (lint ✔, format:check ✔, typecheck ✔, vitest 583/583 across 25 files ✔, build 6/6 ✔, Playwright e2e 13/13 ✔); worktree clean after sabotage restores.
Not checked: Linux/macOS path case-sensitivity at runtime, separate fresh `git clone`.

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (claude-code, claude)

Reviewed `59da880` (`git diff main...HEAD`, 21 files). Every scope item is done: the three CLI copies are gone (250 lines in, 500 out), `CoopError` kinds map to the exit codes in one place, `coop task new --as` goes through core `createTasks` with the same sizing rules as `coop_create_task` (definition of done via `--done`), `coop mcp` reuses `runStdioMcpServer` (and `coop-mcp` now shares it), `bin.ts` sets `process.exitCode` so the stdio server keeps running after `run` returns, and the CA-11 / CA-12 nits each have a test. The worktree → main checkout path is covered by the existing `agents in the worktree reach the board of the main checkout` test running the real CLI. No blocking findings:

1. [nit] `packages/core/src/project/authoring.ts` (`createTasks`) — `onlyMissingRefs` is true when every error is a well-formed but unknown id, so `coop task new --depends CA-99` exits 3 (not found) while `--depends foo` exits 1; reasonable, but the variable name hides that a syntactically valid id is the only case. A comment would help the next reader.
2. [nit] `sizingProblems(…, { strict })` — owner tasks without files, sub-points or definition of done are accepted (as CA-10 did). Fine for drafts; the page (CA-09 / CA-23) should show such tasks as incomplete before anyone takes them.
3. [nit] `run.ts` HELP lists `mcp` under "Owner"; it is what agents' MCP configs start (CA-14 writes `coop mcp` into them). A line under its own heading would be clearer.

**Checks:** sabotage of my own — sizing not strict for agents (`{ strict: false }` in `createTasks`) → `commands.test.ts > task new > refuses a task above 2 days and asks agents for sub-points…` and `server.test.ts > coop_create_task > refuses a task without files, sub-points or a definition of done` failed (2), restored, worktree clean. `pnpm check` on `59da880` → exit 0 (lint ✔ format ✔ typecheck ✔ test 583/583 ✔ build ✔ e2e 13/13 ✔). `git merge-tree` against `main` and against `feat/agent-adapters` (CA-14): both clean, no conflicts.

Verdict: **done**.
