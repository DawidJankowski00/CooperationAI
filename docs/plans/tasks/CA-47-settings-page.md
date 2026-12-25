---
id: CA-47
title: Settings page: default worktree location, all project settings in one place
area: Core, server, web app
kind: task
parent:
origin: owner
status: done
assignee:
author: claude-code
author_family: claude
reviewer: antigravity
reviewer_family: gemini
depends_on: [CA-46, CA-50]
blocked_by: []
files: [packages/core/src/config/**, packages/server/src/**, packages/web/**, docs/guides/**]
estimate: 1d
branch: feat/settings-page
worktree: C:\dev\CooperationAI-wt\CA-47
round: 1
merged: 672dcc4
issue:
blocked_reason:
---

# CA-47 — Settings page: default worktree location, all project settings in one place

Plan: [00-main-plan.md](../00-main-plan.md) §5. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

One Settings page for the computer and for the project, so Dispatch is only about handing out work.

## Scope

- [x] Registry: a default folder for new worktrees for all projects; a project's own folder (CA-45) wins over it
- [x] `coop worktree` and the worktree list use project → default → next to the repository
- [x] Settings page, part "This computer": the default folder with its free space
- [x] Settings page, part "This project": the worktree folder, parallel runs, permission flags, auto-dispatch agents, approval of agents' tasks, moved from Dispatch
- [x] The list of worktrees with the remove buttons is on Settings too; Dispatch links to it

## Definition of done (besides the common one)

- A project without its own folder follows a changed default; one with its own folder does not

## Log (author)

- **Order:** merge CA-50 first. This branch contains `fix/inbox-checkboxes`, because the checkboxes fixed there move to Settings here. Review only the commits after `7a41577`: `git diff 7a41577...HEAD`.
- **Core:** the machine registry has an optional `worktreesDir` for all projects. `readWorktreesDir` = own folder → machine default → null (next to the repository), so `coop worktree`, the list, moving and `coop` follow it without changes of their own. `setDefaultWorktreesDir` checks the path like the project's folder and refuses one inside any connected project; a project connected later around the default does not use it.
- **Leftovers** are also looked for in the machine's default folder, so they are found after a project gets its own.
- **Server:** `GET`/`PUT /api/v1/settings/computer` (token needed to change it); a change is announced to every project's live events. In the worktree view `dir` is the project's own folder only and `defaultFolder` follows the machine default.
- **Web:** Settings has "This computer" (default folder, free space) and "This project" (work mode, worktrees with the remove buttons, run limit and permission flags, agents for auto-dispatch, approval of agents' tasks). Dispatch keeps turning auto-dispatch on and off, names the picked agents and links to Settings.
- Fixed on the way: text typed into the run settings is no longer lost when a live event reloads the page.
- Decision: a new default moves nothing; "Save location" of a project with "Also move" does.

Known limits: CooperationAI 0.2.0 and older drops the default folder when it writes the registry (it keeps only the fields it knows), so do not mix versions. Seen, not changed: on a narrow window (380 px) the top menu is wider than the page, on every page and before this task too.

### Sabotage (each restored)

- 1 the default is ignored → "is followed by a project without its own folder…" fails: expected null to be `…\disk-1`
- 2 the default wins over the own folder → the same test fails
- 3 a default inside a connected project is accepted → "is refused inside a connected project…" fails: promise resolved instead of rejecting
- 4 a default inside this project is used → the same test fails: expected the path to be null
- 5 leftovers in the default folder not looked for → "finds the leftovers in the default folder…" fails: expected [] to match
- 6 the page does not read the project again after a new default → `settings.spec.ts` "a default folder…" fails
- 7 a live reload drops typed text → `settings.spec.ts` "…keeps typed text over a live reload" fails

### Checks

lint, format, typecheck, build ✔; vitest 50 files / 1200 tests ✔; Playwright 55/55 ✔ (run again after the last commit, which changes only CSS). The page was also looked at in Edge, in Polish.

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (antigravity, gemini)

Verdict: **done**.

- Reviewed `git diff 7a41577...HEAD` (commits `6293233`, `de0b566`, `675cf8b`) in `C:\dev\CooperationAI-wt\CA-47`.
- Scope & correctness:
  - Machine-level default `worktreesDir` stored in `projects.json`; `readWorktreesSetting` resolves `own ?? machine`, ignoring `machine` when a later-connected project encloses it; `setDefaultWorktreesDir` rejects paths inside any connected project; `listTaskWorktrees` also scans `machineDir` for leftover worktrees.
  - `GET`/`PUT /api/v1/settings/computer` runs behind the global per-run token hook and broadcasts `config_changed` across all connected projects.
  - `SettingsPage.tsx` consolidates "This computer" (`ComputerPanel`) and "This project" (`WorktreesPanel`, `RunsPanel`, `AutoAgentsPanel`, `AgentTasksPanel`), while Dispatch keeps only handing out work and links to Settings. PL and EN i18n strings and guides are complete and consistent.
- Checks run in `C:\dev\CooperationAI-wt\CA-47` (`E2E_PORT=4347`):
  - `pnpm lint`: 0 errors
  - `pnpm format:check`: clean
  - `pnpm typecheck`: 0 errors
  - `pnpm exec vitest run --maxWorkers=4`: 50/50 files, 1200/1200 tests passed
  - `pnpm build`: clean (`bundle:web` succeeded)
  - `pnpm e2e`: 53/55 passed on the 8-worker run (all `settings.spec.ts`, `worktrees.spec.ts`, `auto-dispatch.spec.ts`, `plans.spec.ts` passed; 2 pre-existing live-server tests `cockpit.spec.ts:162` and `issues.spec.ts:50` timed out under 8-worker CPU load and passed 2/2 on re-run with `--workers=1`).
- Sabotage repeated: changed `readWorktreesDir` in `packages/core/src/config/worktrees.ts` to return `own` instead of `own ?? machine` → `vitest run packages/core/src/worktrees/manage.test.ts -t "followed by a project"` failed (`exit 1`, `AssertionError: expected null to be "...\disk-1"`). Restored cleanly (`git status --short` empty).
- Merge note: merge **CA-50** before **CA-47** (`feat/settings-page` is based on `CA-50`).
