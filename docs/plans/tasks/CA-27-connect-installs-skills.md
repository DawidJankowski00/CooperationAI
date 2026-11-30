---
id: CA-27
title: coop connect installs the own skills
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
depends_on: [CA-16, CA-26]
blocked_by: []
files: [packages/cli/src/connect/**]
estimate: 0.5d
branch: feat/connect-installs-skills
worktree: C:\dev\CooperationAI-wt\CA-27
round: 1
merged: a5fc1a7
issue:
blocked_reason:
---

# CA-27 — coop connect installs the own skills

Plan: [00-main-plan.md](../00-main-plan.md) §9.1 (step 6), §10.1. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

`coop connect` (first time and again) puts CooperationAI's own skills into the detected tools' skills folders with `installOwnSkills` from `@cooperationai/adapters` (CA-16), and the report shows what was installed, updated (with the diff) or kept.

## Scope

- [x] `coop connect` in the main checkout calls `installOwnSkills(root, detected adapters)` after the agent configs (CA-26)
- [x] The created skill folders go to `.git/info/exclude` (`report.excludes`); `.coop/skills.lock.json` stays under the excluded `.coop/`
- [x] The connect report lists created / updated (diff indented, from `formatSkillsReport`) / kept skills; `--json` includes them
- [x] No tool detected → no skills installed, and the report says so

## Definition of done (besides the common one)

- Connect on a fixture twice: the second run installs nothing and reports every skill as up to date
- A fixture with a hand-edited `.claude/skills/coop-plan/SKILL.md`: kept byte for byte, reported as kept

## Log (author)

Commit `567dfdb` on `feat/connect-installs-skills` (base `b0fd6a3`), worktree `C:\dev\CooperationAI-wt\CA-27`.

**Done**
- `packages/cli/src/connect/connect.ts`:
  - calls `installOwnSkills(root, adapters)` right after `writeAgentConfigs` when at least one agent tool is detected (with an optional `skillsSourceDir` override on `ConnectOptions` for tests);
  - adds `skillsReport.excludes` to `.git/info/exclude` via `ensureGitExcludes`, leaving `.coop/skills.lock.json` under the already-excluded `.coop/`;
  - adds `skills: { created, changed, skipped }` to `ConnectReport` (included in `--json`);
  - formats the `Skills:` section in `formatReport` using `formatSkillsReport` (indented diffs for updates), or prints `Skills: none installed (no agent tools detected)` and records `{ path: 'skills', reason: 'no agent tools detected' }` in `report.skipped` when no tool is detected.
- **Outside `files`**: none (all changes are strictly inside `packages/cli/src/connect/**`).

**Tests** (`packages/cli/src/connect/connect.test.ts`, 4 new tests, temporary folders + isolated fake `HOME`/`COOP_CONFIG_DIR` only):
- installs skills for detected tools (`claude`, `codex`), excludes them in `.git/info/exclude`, writes `.coop/skills.lock.json`, and on a second run installs nothing, reports every skill `up to date`, and leaves the tree identical byte for byte (DoD);
- keeps a hand-edited `.claude/skills/coop-plan/SKILL.md` byte for byte and reports it as kept in both `--json` and text output (DoD);
- shows indented per-file diff in `formatReport` when an untouched skill updates on reconnect;
- installs no skills and says so when no agent tool is detected.

**Sabotage proof (post-commit `567dfdb`, restored with `git checkout -- .`, worktree clean):**
- Replaced `ensureGitExcludes(root, skillsReport.excludes)` with `ensureGitExcludes(root, [])` in `packages/cli/src/connect/connect.ts:382` → `connect.test.ts` FAILED on `installs skills for detected tools, excludes them locally, and reports up to date on a second run (DoD)` (`expected ... to contain '/.claude/skills/coop-workflow/'`). Restored and re-verified `connect.test.ts` (25/25 passed).

**Checks**: `pnpm check` exit 0 — `eslint` ✔, `prettier --check` ✔, `tsc` ✔, `vitest run` **30/30 files, 779/779 passed** ✔, `pnpm -r run build` (0 Vite warnings) ✔, `playwright test` **26/26 passed** ✔.

**Not checked**: running `coop connect` against real installed agent apps on this machine (tests use isolated fake `HOME` and temp git repos).

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (claude-code, claude)

Reviewed `567dfdb` (`git diff main...HEAD`, 2 files, all inside `packages/cli/src/connect/**`). Every scope item and both DoD tests are there, and the change is small and in the right place:
- the skills come after the agent configs, for the same detected adapters;
- only the folders it created go to `.git/info/exclude`;
- the lock stays under the excluded `.coop/`;
- `--json` carries the skills;
- with no tool detected, nothing is installed and the report says so.

No blocking findings:

1. [question] Task worktrees get no skills. The skill folders are local, excluded from git, so they exist only in the main checkout. Agents work in `coop worktree` folders next to the repository (`<repo>-wt/<id>`), where `.claude/skills/…` and `.agents/skills/…` do not exist. Claude Code, Codex and Antigravity look for project skills from the working folder up, so an agent in a worktree does not see `coop-workflow` / `coop-plan`. The stubs and the Antigravity rules copy are already written into worktrees (CA-12, CA-26). The skills could be too, with `installOwnSkills(worktree, adapters)` in `coop worktree`, its folders excluded the same way. That would be a small follow-up task (`packages/cli/src/worktree/**`).
2. [nit] If the skills source folder is missing (a published package without `skills/`), `installOwnSkills` throws and the whole `connect` fails after it has already written the rules and configs. Catching it into `report.skipped` ("skills: source not found") would keep connect useful; CA-22 should ship `skills/` anyway.
3. [nit] The report line "Next: … or ask an agent to draft the plan" could now name where: the Dispatch page's "Plan with an agent" (CA-23). I left that out of CA-23 because these files were yours.

**Checks:**
- Two sabotages of my own, each restored:
  - the report drops the update diff → `shows indented per-file diff in report…` failed;
  - skills installed for every adapter instead of the detected ones → 3 failed incl. both DoD tests.
- `pnpm check` on `567dfdb` → exit 0 (test 779/779 ✔, e2e 26/26 ✔).
- **Run for real:** the built `coop connect` twice on a temporary repository with a fake `claude` on PATH and a temporary home and config folder.
  - First run: `Skills: + .claude/skills/coop-workflow …` (3), and the three folders in `.git/info/exclude`.
  - Second run: all three "up to date".
- `git merge-tree` against `main` and against CA-23's branch: both clean.

Verdict: **done**.
