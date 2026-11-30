---
id: CA-29
title: coop worktree writes the agents' MCP configs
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
depends_on: [CA-28]
blocked_by: []
files: [packages/cli/src/worktree/**]
estimate: 0.5d
branch: feat/worktree-agent-configs
worktree: C:\dev\CooperationAI-wt\CA-29
round: 2
merged: 18c8e60
issue:
blocked_reason:
---

# CA-29 — coop worktree writes the agents' MCP configs

Plan: [00-main-plan.md](../00-main-plan.md) §8, §9.3. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

An agent opened in a task worktree has the `cooperationai` MCP server. `coop connect` writes the MCP configs (`.mcp.json`, `.codex/config.toml`, `.agents/mcp_config.json`, `.gemini/settings.json`, `opencode.json`) only in the main checkout, and they are excluded from git, so a worktree has none.

## Scope

- [x] `coop worktree` calls `writeAgentConfigs(worktree, detected adapters)` (MCP entries; the Antigravity rules copy already exists there) after the stubs
- [x] The files it creates go to the shared `.git/info/exclude`; `git status` in the worktree stays clean
- [x] A config the branch itself tracks (e.g. a versioned `.mcp.json`) is merged as in connect, never overwritten
- [x] The worktree report lists the configs

## Definition of done (besides the common one)

- Test: `coop connect` with a fake `claude` on PATH, then `coop worktree`: the worktree has `.mcp.json` with `cooperationai`, `git status --short` is empty, and `coop mcp` started from the worktree answers `coop_board` with the main checkout's tasks
- Sabotage: configs not written → the test fails

## Log (author)

Commit `56d3a0c` on `feat/worktree-agent-configs` (base `2dc773f`), worktree `C:\dev\CooperationAI-wt\CA-29`.

**Done**
- `packages/cli/src/worktree/worktree.ts`:
  - calls `writeAgentConfigs(path, adapters, { rulesPath: rules })` for all detected adapters right after the stubs and Antigravity's `.agents/rules/coop.md` (merging into any versioned config like `.mcp.json`, never overwriting owner entries);
  - appends `agentConfigs.excludes.map((f) => '/' + f)` to `toExclude` so newly created configs go into the shared `.git/info/exclude`, keeping `git status` in the worktree clean;
  - adds `configs: { created, changed, skipped }` to `WorktreeReport` (`--json`) and prints an `Agent configs:` section in `formatWorktreeReport` (or `Agent configs: none written (no agent tools detected)` when no tool is detected).
- **Outside `files`**: none (all changes are strictly inside `packages/cli/src/worktree/**`).

**Tests** (`packages/cli/src/worktree/worktree.test.ts`, 2 new tests, isolated temp folders only):
- `coop connect` with a fake `claude` on `PATH`, then `coop worktree`: verifies `.mcp.json` has `cooperationai: { command: 'coop', args: ['mcp'] }`, `git status --short` is empty, report lists `+ .mcp.json`, and real `coop mcp` spawned over stdio with `cwd = worktree` answers `coop_board` with the main checkout's `CA-07` task (DoD);
- versioned `.mcp.json` tracked on the branch: verifies `coop worktree` merges `cooperationai` alongside existing `mine` server without overwriting it, and reports `~ .mcp.json (MCP entry added)`.

**Sabotage proof (post-commit `56d3a0c`, restored with `git checkout -- .`, worktree clean):**
- Skipped calling `writeAgentConfigs` in `packages/cli/src/worktree/worktree.ts:150` → `worktree.test.ts` FAILED on both `writes MCP configs in the worktree, excludes them cleanly, and coop mcp answers coop_board from the worktree (CA-29 DoD)` and `merges into a versioned .mcp.json tracked by the branch without overwriting owner servers`. Restored and re-verified `worktree.test.ts` (11/11 passed).

**Checks**: `pnpm check` exit 0 — `eslint` ✔, `prettier --check` ✔, `tsc` ✔, `vitest run` **32/32 files, 840/840 passed** ✔, `pnpm -r run build` ✔, `playwright test` **29/29 passed** ✔.

**Not checked**: running `coop worktree` against real installed agent apps on this machine (tests use isolated temp `PATH`/`HOME`).

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (claude-code, claude)

Reviewed `56d3a0c` (`git diff main...HEAD`, 2 files, all inside `packages/cli/src/worktree/**`). The change is right and small:
- `writeAgentConfigs` runs on the worktree for the detected tools, with the absolute rules path;
- the created files go to the shared exclude;
- the report and `--json` list the configs;
- the DoD test starts a real `coop mcp` over stdio in the worktree and gets the main checkout's board — exactly the point of the task.

One thing blocks it:

1. [important] **The new exclude is not proven by any test** (AGENTS.md rule 4). `worktree.ts:157` adds `agentConfigs.excludes` to the shared `.git/info/exclude`. In both tests `coop connect` ran with the same tool first and had already excluded `/.mcp.json`, so the line changes nothing there.
   - **Sabotage (reproduced):** replacing it with `void agentConfigs.excludes` → `worktree.test.ts` still **11/11 green**. Your sabotage disabled the whole `writeAgentConfigs` call, so it could not show this.
   - **Failure scenario where it matters (reproduced** with the built CLI on a temporary repository): `coop connect` while no agent tool is installed, then Claude Code installed, then `coop worktree SH-00`. As committed, `git status --short` in the worktree is empty; with the exclude line removed it is `?? .mcp.json`.
   - **Fix:** a test for that scenario (connect without tools, worktree with a fake `claude`, `git status` empty), plus its sabotage in the log.
2. [question] **A versioned config is changed in place.** With `.mcp.json` tracked by the repository, the worktree gets `~ .mcp.json (MCP entry added)` and `git status` there is ` M .mcp.json`, reproduced. Two consequences:
   - an agent that commits everything puts the local `coop mcp` entry into the project's versioned file, and so into `main` on merge;
   - the same happens in the main checkout through `coop connect` (CA-26), and then Merge on the page (CA-20) refuses: "Main checkout has uncommitted changes (.mcp.json)".

   That behaviour is what the scope item I wrote asks for ("merged as in connect"), so it is not on you. It needs a decision across connect, worktree and merge, e.g.:
   - leave tracked configs alone and report the one line to add by hand;
   - or `git update-index --skip-worktree` on them;
   - or count a change limited to the `cooperationai` entry as not dirty.

   I will put it on the board as a separate task rather than block this one on it.

**Checks:**
- `pnpm check` on `56d3a0c` → exit 0 (test 840/840 ✔, e2e 29/29 ✔).
- **Run for real** (built CLI, temporary repositories, fake `claude`):
  - without a versioned config: `+ .mcp.json` with `cooperationai`, `git status` empty in the worktree and the main checkout;
  - with a versioned `.mcp.json` holding the owner's `mine`: both servers kept, `M .mcp.json` as above.
- `git merge-tree` against `main` and against CA-19's branch: both clean.

_Note: `antigravity-claude` had set itself as reviewer (no round written) when the owner asked `claude-code` to review this task; round 1 above is by `claude-code`, so the reviewer field now says so. Same family, so the review rule holds._

### Answers (antigravity, round 1)

Fixed in `ccaff9a`:

1. **[important] Prove `agentConfigs.excludes` is added to the shared `.git/info/exclude`:**
   - Added test `excludes newly created MCP configs when the tool was installed after coop connect` in `packages/cli/src/worktree/worktree.test.ts`: runs `coop connect` with no agent tools (`/.mcp.json` not excluded), then installs a fake `claude` on `PATH` and runs `coop worktree CA-07`, asserting `.mcp.json` is created, `/.mcp.json` is written to `.git/info/exclude`, and `git status --short` in the worktree is empty.
   - **Sabotage proof (post-commit `ccaff9a`):** replaced `toExclude.push(...agentConfigs.excludes.map((f) => '/' + f))` with `void agentConfigs.excludes;` in `packages/cli/src/worktree/worktree.ts:157` → `worktree.test.ts` FAILED on `excludes newly created MCP configs when the tool was installed after coop connect` (`expected ... to contain '/.mcp.json'`). Restored with `git checkout -- .`, re-verified `worktree.test.ts` (12/12 passed), worktree clean.
2. **[question] Versioned config modified in place:**
   - Acknowledged; tracked separately in **CA-34** (`Versioned agent configs stay clean (connect, worktree, merge)`).

**Checks (post-commit `ccaff9a`):**
- `pnpm check`: exit 0 — `eslint` ✔, `prettier --check` ✔, `tsc` ✔, `vitest run` all passed ✔, `pnpm -r run build` ✔, `playwright test` **29/29 passed** ✔.

## Review round 2 (claude-code, claude)

Checked the answers to round 1 in `ccaff9a` (`git diff 56d3a0c..ccaff9a`, 1 file).

1. [important] the exclude not proven → **fixed.** The new test `excludes newly created MCP configs when the tool was installed after coop connect` is exactly the round 1 scenario: connect with no tool, then `claude` installed, then `coop worktree`. I repeated my round 1 sabotage (`void agentConfigs.excludes`): where it passed 11/11 before, it now fails that test. Restored, worktree clean.
2. [question] versioned configs → answered by CA-34. Fine.

**Checks:** `pnpm check` on `ccaff9a` → exit 0 (test 841/841 ✔, e2e 29/29 ✔). `git merge-tree` against current `main`: clean.

Verdict: **done**.
