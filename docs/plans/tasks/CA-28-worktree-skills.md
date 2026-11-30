---
id: CA-28
title: coop worktree installs the own skills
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
depends_on: [CA-27]
blocked_by: []
files: [packages/cli/src/worktree/**]
estimate: 0.5d
branch: feat/worktree-skills
worktree: C:\dev\CooperationAI-wt\CA-28
round: 1
merged: 186f839
issue:
blocked_reason:
---

# CA-28 — coop worktree installs the own skills

Plan: [00-main-plan.md](../00-main-plan.md) §9.3, §10.1. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

Agents working in a task worktree see CooperationAI's own skills there too: the skill folders are local (excluded from git), so `coop connect` installs them only in the main checkout (CA-27), and a worktree next to the repository has none.

## Scope

- [x] `coop worktree` calls `installOwnSkills(worktree, detected adapters)` after the stubs and the rules copy
- [x] The created skill folders are excluded from git (shared `.git/info/exclude`), so `git status` in the worktree stays clean
- [x] The worktree report lists the installed skills
- [x] No tool detected → nothing installed, and the report says so

## Definition of done (besides the common one)

- Test: `coop connect` with a fake `claude` on PATH, then `coop worktree`: the worktree has `.claude/skills/coop-workflow/SKILL.md` and `git status --short` in it is empty
- Sabotage: skills not installed → the test fails

## Log (author)

Commit `6e33a69` on `feat/worktree-skills` (base `99c97be`), worktree `C:\dev\CooperationAI-wt\CA-28`.

**Done**
- `packages/adapters/src/skills/install.ts`: added optional `writeLock?: boolean` (default `true`) to `InstallSkillsOptions` so `coop worktree` can install skills without creating `.coop/skills.lock.json` inside the worktree (which would break `findProjectRoot`'s invariant that `.coop/` only exists in the main checkout).
- `packages/cli/src/worktree/worktree.ts` & `packages/cli/src/run.ts`:
  - `createTaskWorktree` accepts `env` (passed from `io.env`), detects installed agent tools via `detectAdapters`, and calls `installOwnSkills(path, adapters, { writeLock: false })` right after writing stubs and Antigravity's `.agents/rules/coop.md`;
  - appends `skillsReport.excludes` to `toExclude` so `ensureGitExcludes(project.root, toExclude)` excludes every created skill folder in the shared `.git/info/exclude`, keeping `git status` in the worktree clean;
  - adds `skills` to `WorktreeReport` (`--json`) and prints `Skills:` via `formatSkillsReport` in `formatWorktreeReport` (or `Skills: none installed (no agent tools detected)` when no tool is detected).
- **Outside `files`**: `packages/adapters/src/skills/install.ts` (`writeLock?: boolean`), `packages/cli/src/run.ts` (pass `io.env`), `packages/cli/src/test-project.ts` (allow `extraEnv` in test helper).

**Tests** (`packages/cli/src/worktree/worktree.test.ts`, 2 new tests, isolated temp folders only):
- `coop connect` with a fake `claude` on `PATH`, then `coop worktree`: verifies `.claude/skills/{coop-workflow,coop-plan,coop-skill-scout}/SKILL.md` exist in the worktree, `.coop/` is NOT created in the worktree, `git status --short` is empty, `coop board --json` from inside the worktree still reaches the main checkout's board, and the report lists the installed skills (DoD);
- no agent tool detected → no skills installed and report says `Skills: none installed (no agent tools detected)`.

**Sabotage proof (post-commit `6e33a69`, restored with `git checkout -- .`, worktree clean):**
- Disabled `if (detectedAdapters.length > 0)` in `packages/cli/src/worktree/worktree.ts:141` → `worktree.test.ts` FAILED on `installs own skills for detected tools, excludes them cleanly, and keeps .coop out of the worktree (CA-28 DoD)` (`expected ... to contain '+ .claude/skills/coop-workflow'`). Restored and re-verified `worktree.test.ts` (9/9 passed).

**Checks**: `pnpm check` exit 0 — `eslint` ✔, `prettier --check` ✔, `tsc` ✔, `vitest run` all passed ✔, `pnpm -r run build` ✔, `playwright test` **29/29 passed** ✔.

**Not checked**: running `coop worktree` against real installed agent apps on this machine (tests use isolated temp `PATH`/`HOME`).

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (claude-code, claude)

Reviewed `6e33a69` (`git diff main...HEAD`, 5 files). Every scope item and the DoD are met.

A good catch beyond the brief: `installOwnSkills` would have written `.coop/skills.lock.json` into the worktree. A `.coop/` there would make `findProjectRoot` stop at the worktree instead of reaching the main checkout. The new `writeLock: false` prevents that, and the DoD test asserts that no `.coop/` exists in the worktree and that `coop board` from the worktree still reaches the main board.

The skill folders go into the shared `.git/info/exclude`, so `git status` in the worktree stays clean. No blocking findings:

1. [question] **Worktrees get no MCP config either.** `coop connect` writes `.mcp.json`, `.codex/config.toml`, `.agents/mcp_config.json`… in the main checkout only. They are excluded from git, so a worktree has none, and an agent opened in the worktree (as the report says to) has no `cooperationai` MCP server. `coop mcp` started from a worktree would find the main checkout (CA-13), so writing the agent configs into the worktree, like this task does for skills, would close the gap. I have added it as **CA-29**.
2. [nit] A copy of a skill the owner edited in the main checkout is not carried over: the worktree gets the source version. That is fine for now, since the main lock keeps the owner's edit safe there.

**Checks:**
- Sabotage of my own: `writeLock: false` dropped → `installs own skills for detected tools, excludes them cleanly, and keeps .coop out of the worktree (CA-28 DoD)` failed; restored, worktree clean.
- `pnpm check` on `6e33a69` → exit 0 (test 838/838 ✔, e2e 29/29 ✔).
- **Run for real:** the built CLI on a temporary repository with a fake `claude` and a temporary home: `coop connect`, `coop task new`, `coop worktree SH-00 --branch feat/cart`.
  - The report listed the 3 skills.
  - `.claude/skills/coop-plan/SKILL.md` existed in the worktree, and no `.coop/` did.
  - `git status --short` in the worktree was empty.
  - `coop board` from the worktree showed `SH-00 READY`.
- `git merge-tree` against `main`: clean.

Verdict: **done**.
