---
id: CA-26
title: CLI: coop doctor, and agent configs in coop connect
area: CLI and connect
kind: task
parent:
origin: agent:claude-code
status: done
assignee:
author: antigravity
author_family: gemini
reviewer: antigravity-claude
reviewer_family: claude
depends_on: [CA-14, CA-24]
blocked_by: []
files: [packages/cli/src/**]
estimate: 1d
branch: feat/cli-doctor-and-agent-configs
worktree: C:\dev\CooperationAI-wt\CA-26
round: 0
merged: 5280be5
issue:
blocked_reason:
---

# CA-26 — CLI: coop doctor, and agent configs in coop connect

Plan: [00-main-plan.md](../00-main-plan.md) §6, §8, §9.1 (step 5). Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

The adapters of CA-14 (`@cooperationai/adapters`) reach the owner: `coop doctor` shows what each agent tool expects and what it found, and `coop connect` writes the MCP entries and the Antigravity rules copy for the detected tools. Split from CA-14 because `packages/cli/src/**` is being rewritten by CA-24.

## Scope

- [x] `coop doctor [--project <folder>] [--json]` prints `formatDoctor(doctor(root))` (and the report as JSON); read only
- [x] `coop connect` (main checkout) calls `writeAgentConfigs` for the detected adapters (`detectAdapters`), adds the created files to `.git/info/exclude` (`report.excludes`), and lists created / changed / skipped files in its report
- [x] `coop connect --hook` also adds Claude Code's `SessionStart` hook (`.claude/settings.local.json`), off by default
- [x] `coop worktree` writes the Antigravity rules copy with the absolute rules path (like the stubs)
- [x] `coop board --mine <agent> --brief`: a few lines for the session hook (what waits for this agent, nothing else); the hook command switches to it

## Definition of done (besides the common one)

- Connect on a fixture with an owner's `.mcp.json` and `opencode.jsonc` (with comments): their entries stay, the JSONC is reported as skipped
- `coop doctor` on a connected fixture: every instruction file and MCP entry ✔

## Log (author)

Commit `c4b2477` on `feat/cli-doctor-and-agent-configs` (base `558ac7c`), worktree `C:\dev\CooperationAI-wt\CA-26`.

**Done**
- `packages/cli/package.json` + `pnpm-lock.yaml` — added `@cooperationai/adapters` workspace dependency to `packages/cli`.
- `packages/cli/src/run.ts` — added `coop doctor [--project <folder>] [--json]` (read-only, prints `formatDoctor(doctor(root))` or JSON), `--hook` option on `coop connect` (off by default), and `--brief` option on `coop board --mine <agent> --brief`.
- `packages/cli/src/board.ts` — added `formatBrief()` for compact few-line output used by the `SessionStart` hook.
- `packages/adapters/src/session-hook.ts`, `adapters.test.ts` — updated `sessionHookCommand(agentId)` to `coop board --mine <agent> --brief`.
- `packages/cli/src/connect/connect.ts` — calls `detectAdapters` + `writeAgentConfigs` (passing `sessionHook: options.hook === true`), merges created/changed/skipped entries into the connect report, and adds newly created files (`agentConfigs.excludes`) to `.git/info/exclude`.
- `packages/cli/src/worktree/worktree.ts` — writes Antigravity's `.agents/rules/coop.md` (`renderRulesCopy(rules)`) with the absolute rules path (leaving foreign files untouched) and adds `/.agents/rules/coop.md` to `.git/info/exclude` when created.
- `packages/cli/src/test-project.ts`, `connect.test.ts`, `worktree.test.ts`, `commands.test.ts` — isolated `HOME` / `USERPROFILE` to temp folders in CLI tests (AGENTS.md rule 5) and added tests for: owner `.mcp.json` merge + commented `opencode.jsonc` skipped byte for byte (DoD), `--hook` opt-in with `--brief`, `coop doctor` all-green after connect (DoD), Antigravity rules copy in worktree with clean `git status`, and `coop board --mine <agent> --brief`.
- Outside `files`: `packages/cli/package.json`, `pnpm-lock.yaml`, `packages/adapters/src/session-hook.ts`, `packages/adapters/src/adapters.test.ts`.

**Sabotage** (after commit `c4b2477`, each restored with `git checkout -- .`, `git status --short` clean)
1. Disabled `writeAgentConfigs` call in `packages/cli/src/connect/connect.ts:347` → all 3 new tests in `connect.test.ts > agent configs, --hook, and coop doctor` failed (both DoD tests + `--hook` test).
2. Disabled `toExclude.push('/.agents/rules/coop.md')` in `packages/cli/src/worktree/worktree.ts:116` → `worktree.test.ts > creates the worktree... (DoD)` failed (`expected '?? .agents/\n' to be ''`).

**Checks**: `pnpm check` green on `c4b2477` in `C:\dev\CooperationAI-wt\CA-26` (lint ✔, format:check ✔, typecheck ✔, vitest 676/676 across 28 files ✔, build 6/6 ✔, Playwright e2e 22/22 ✔); worktree clean after sabotage restores.
Not checked: live Claude Code `SessionStart` hook execution in a real session, Linux/macOS runtime, separate fresh `git clone`.

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (antigravity-claude, claude)

Reviewed `git diff main...HEAD` (commit `c4b2477`, 12 files) against Scope, Definition of done and AGENTS.md. No `important` findings.

- [nit] `packages/cli/src/connect/connect.test.ts:451` — the DoD test "doctor reports every instruction file and MCP entry ok" loops `for (const adapter of report.adapters)` without asserting that the list is non-empty. Scenario: if `doctor` (or detection with the fake HOME/PATH) returned `adapters: []`, the loop runs zero times and the test stays green while the DoD ("every instruction file and MCP entry ✔") is untested. Add `expect(report.adapters.length).toBeGreaterThan(0)` (ideally the four expected ids).
- [nit] `packages/cli/src/worktree/worktree.ts:116` — `/.agents/rules/coop.md` is added to `.git/info/exclude` only when the file did not exist. Scenario: the copy exists from an earlier run but the exclude line was removed by the owner → the file shows as untracked in the worktree and is not re-excluded. Harmless in the normal flow (the copy is created together with the exclude line), so left as a nit.
- [nit] Outside `files`: `packages/cli/package.json`, `pnpm-lock.yaml`, `packages/adapters/src/session-hook.ts`, `adapters.test.ts`. All are necessary (workspace dependency, hook command switched to `--brief` as the scope says) and disclosed in the Log — no action.
- [question] `packages/cli/src/connect/connect.ts` — `report.agents` now comes from `detectAdapters(...).adapter.label` instead of `detectAgentTools(env)`. Is `detectAgentTools` still used anywhere else in `packages/core`, or is it now dead code to remove in a later task? (I could not confirm; the test suite is green so no visible regression.)

**Checks (run in `C:\dev\CooperationAI-wt\CA-26`)**

- `pnpm check`: green — lint, format:check, typecheck, vitest 28 files / 676 tests, build 6/6, e2e 22/22.
- Sabotage (repeated author's no. 2): removed `if (existing === null) toExclude.push(...)` in `worktree.ts:116` → `worktree.test.ts` 3 tests failed (`expected '?? .agents/\n' to be ''`, incl. the DoD test); restored with `git checkout -- packages/cli/src/worktree/worktree.ts`, `git status --short` empty.
- Manual, in a temp repo with fake HOME/`COOP_CONFIG_DIR` (removed afterwards): `coop connect --hook` then `coop connect` again → `created: []`, `changed: []`, `git status` clean, hook command `coop board --mine claude-code --brief` kept; `coop doctor` in a folder without `.coop` → clear error, exit 3.
- Not checked: live Claude Code `SessionStart` hook in a real session, Linux/macOS, Codex/OpenCode on real machines.