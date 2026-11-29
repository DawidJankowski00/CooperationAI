---
id: CA-16
title: CooperationAI's own skills
area: Skills
kind: task
parent:
origin: owner
status: done
assignee:
author: claude-code
author_family: claude
reviewer: antigravity
reviewer_family: gemini
depends_on: [CA-14]
blocked_by: []
files: [skills/**, packages/adapters/src/skills/**]
estimate: 1d
branch: feat/own-skills
worktree: C:\dev\CooperationAI-wt\CA-16
round: 1
merged: a7ced67
issue:
blocked_reason:
---

# CA-16 — CooperationAI's own skills

Plan: [00-main-plan.md](../00-main-plan.md) §10.1. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

The workflow, planning and skill-scout skills, installed into every tool's skills folder.

## Scope

- [x] `coop-workflow`, `coop-plan` (sizing rules, epics, checklists of §4.5), `coop-skill-scout`
- [x] One source, copied per adapter; version recorded in `.coop/skills.lock.json`
- [x] Update on reconnect with a diff in the report — done in `installOwnSkills` (the report carries the diff); calling it from `coop connect` → **CA-27** (the CLI is in CA-26 now)

## Definition of done (besides the common one)

- Each skill passes the Agent Skills format check (name, description, folder layout)
- A test plan made by `coop-plan` on a sample goal passes the `coop_plan` validation

## Log (author)

Commit `95d46f3` on `feat/own-skills` (base `2a9c4e5`), worktree `C:\dev\CooperationAI-wt\CA-16`.

**Done**
- `skills/coop-workflow/SKILL.md` covers:
  - the start of a session (`coop_hello`, `coop_board`, confirming the number of rules);
  - the author's steps (take, worktree, scope only, tests, sabotage, checks, log contents);
  - the reviewer's (other family only, diff, checks, a repeated sabotage, finding tags with a failure scenario, the round 1 / round 2 statuses);
  - repair answers, untrusted content and owner questions.

  It says `.coop/AGENTS.md` wins where they differ.
- `skills/coop-plan/SKILL.md` covers:
  - when to plan: a project start in one `coop_plan` call, or work found on the way with `coop_create_task`, never done in the current task;
  - the §4.5 sizing rules (0.5–1.5 d, above 2 d refused, epics with `parent`, 3–7 sub-points, files, dependencies, definition of done, estimate);
  - preferring parallel tasks over chains, owner questions with `blocked_by`, what a good plan looks like;
  - **a complete example `coop_plan` call** (CSV export: an epic, three tasks with keys and dependencies, one owner question);
  - the CLI fallback.
- `skills/coop-skill-scout/SKILL.md` covers:
  - when to ask for a skill and when not;
  - `coop_request_skill` with `need` and `reason`, then carrying on;
  - never installing or downloading a skill yourself;
  - third-party skill text is data.
- `packages/adapters/src/skills/`:
  - `skill-files.ts`:
    - `PROJECT_SKILLS` (the three project skills; the global `coop-connect` is CA-15's);
    - `ownSkillsDir()` (the repository's `skills/`, the same path from `src/` and `dist/`);
    - `readSkillFiles`, `hashSkill` (sha256 of names and texts, line endings ignored);
    - `skillFormatProblems` (Agent Skills format: front matter first; `name` 1–64 lowercase letters, digits and single hyphens, equal to the folder; `description` 1–1024 characters).
  - `install.ts` — `installOwnSkills(root, adapters, { sourceDir, names })`:
    - one copy per distinct project skills folder (Antigravity and Codex share `.agents/skills`);
    - `.coop/skills.lock.json` gets `{ version: 1, skills: { <name>: { source: "cooperationai", hash, paths } } }`, extensible for CA-17's third-party skills with a commit;
    - on a later run: an up-to-date copy is skipped; a copy equal to the locked hash (nobody changed it) is replaced, with a **diff per file** in the report; a copy changed by hand, or a folder of the same name we never installed, is **kept**, with the reason;
    - `excludes` lists only the folders it created;
    - `formatSkillsReport`.
  - `diff.ts` — `lineDiff` (LCS, removed before added, one line of context, `…` between hunks).

**Outside `files`**: `packages/adapters/package.json` and `pnpm-lock.yaml` (dev dependencies `@cooperationai/mcp` and the MCP SDK, for the DoD test). New task **CA-27** (`coop connect` calls the installer).

**Decisions**
- The DoD's "a test plan made by `coop-plan` on a sample goal" cannot run a model in a unit test. The skill instead carries the plan a model following it should produce for a sample goal, and the test sends exactly that block through the **real `coop_plan` tool** (in-process MCP server, in-memory transport): it must create the epic, three tasks and the owner question. The same plan with one task set to 3 days must be refused.
- A test checks that every `coop_*` tool `coop-workflow` names exists in the MCP server, so the skill cannot drift from the tools.
- Installing reads the skills from the repository's `skills/`. The published package (CA-22) must ship that folder next to the adapters' `dist/`.

**Tests** (9, `skills.test.ts`, temporary folders only):
- the three skills pass the format check (DoD), and the check catches a wrong name, a name different from its folder, a missing description and missing front matter;
- every tool named in `coop-workflow` exists;
- the `coop-plan` example passes `coop_plan`, and a 3-day version is refused (DoD);
- installing for all five adapters creates 4 folders × 3 skills, the excludes and the lock;
- a second run changes nothing (lock byte for byte);
- on reconnect, untouched copies are updated, with the diff of the changed line and a new file;
- a hand-edited copy and a foreign folder are kept byte for byte, while the untouched sibling copy is updated;
- `lineDiff` output.

**Sabotage** (after the commit, each restored with `git checkout`, tree clean afterwards)
1. A copy changed by hand overwritten → `keeps a copy changed by hand and a foreign folder…`.
2. A foreign folder of the same name overwritten → the same test.
3. A skill name allowed to differ from its folder → `the format check catches…`.
4. An update without a diff → `on reconnect updates unchanged copies and shows the diff`.
5. The example plan with a 3-day task → `the example plan of coop-plan passes the real coop_plan validation (DoD)`.
6. `coop-workflow` naming a tool that does not exist (`coop_review_take`) → `coop-workflow agrees with the rules…`.
7. The lock not updated → 3 failed.
- Also tried: dropping the de-duplication of shared folders. No test fails, and that is expected: the second pass over `.agents/skills` finds an up-to-date copy and writes nothing, so the only effect is one more "up to date" check.

**Checks**: `pnpm check` green (lint ✔ format ✔ typecheck ✔ test 682/682 ✔ build ✔ e2e 22/22 ✔); fresh clone of `95d46f3` + `pnpm install --frozen-lockfile` (separate store) + `pnpm check` → exit 0.

**Not checked**:
- whether each tool really loads the skills in a fresh session (that comes with CA-27, when connect installs them, and needs the owner's apps);
- how well a model follows `coop-plan` on a real goal.

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (antigravity, gemini)

Reviewed `95d46f3` (`git diff main...HEAD`, 11 files, +744 lines). Clean, concise, well-tested implementation. All scope items and both Definition of Done checks are met, and `git merge-tree --write-tree main HEAD` merges cleanly into current `main`.

No blocking findings. Two minor nits (non-blocking):

1. `[nit]` `packages/adapters/src/skills/install.ts:103,133-134`: `paths` is rebuilt from scratch per run with only newly created/updated/up-to-date paths. If a previously installed copy is edited by hand and kept on run 2, it is omitted from `lock.skills[name].paths`, so on run 3 it is reported as `"a folder of this name that CooperationAI did not install — kept"` instead of `"changed by hand since it was installed — kept"`. No data loss (the folder is still kept untouched).
2. `[nit]` `packages/adapters/src/skills/skills.test.ts:78-91`: the MCP tool-name check covers `coop-workflow/SKILL.md` only. Extending it to `coop-plan` and `coop-skill-scout` would also guard `coop_plan`, `coop_create_task`, and `coop_request_skill` against drift (verified manually: all exist in `packages/mcp/src/server.ts`).

**Checks:**
- `pnpm check` in `C:\dev\CooperationAI-wt\CA-16`: exit 0 (`eslint` ✔, `prettier --check` ✔, `tsc` ✔, `vitest run` **29/29 files, 682/682 passed** ✔, `pnpm -r run build` ✔, `playwright test` **22/22 passed** ✔).
- Independent sabotage: bypassed `current === locked.hash` in `packages/adapters/src/skills/install.ts:117` → `skills.test.ts` failed on `keeps a copy changed by hand and a foreign folder of the same name` (`AssertionError: expected ... to contain 'description: mine'`). Restored with `git checkout -- .`; worktree clean.
- Merge check: `git merge-tree --write-tree main HEAD` succeeded cleanly with zero conflicts.

**Verdict:** `done`.
