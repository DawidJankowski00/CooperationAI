---
id: CA-45
title: Owner chooses where worktrees are created, from the web app
area: Web app
kind: task
parent:
origin: owner
status: done
assignee:
author: claude-code
author_family: claude
reviewer: antigravity
reviewer_family: gemini
depends_on: []
blocked_by: []
files: [packages/core/src/config/**, packages/core/src/worktrees/**, packages/core/src/merge/merge.ts, packages/cli/src/worktree/**, packages/server/src/server.ts, packages/web/src/dispatch/**, packages/web/src/api/**, packages/web/src/i18n/**, packages/web/e2e/**, docs/guides/**]
estimate: 1.5d
branch: feat/worktree-location
worktree: C:\dev\CooperationAI-wt\CA-45
round: 1
merged: 16073e2
issue:
blocked_reason:
---

# CA-45 — Owner chooses where worktrees are created, from the web app

Plan: [00-main-plan.md](../00-main-plan.md) §9.3 (worktrees). Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

Worktrees always go next to the repository (`<repo>-wt/<id>`), so they fill the disk the repository is on. The owner can choose another folder (e.g. on another drive) for a project on the page, and `coop worktree` uses it for every new worktree.

## Scope

- [x] Core: the folder is kept per project in the **machine registry** (`projects.json`), not in `.coop/config.json`: a disk path is different on every computer. Worktrees go to `<folder>/<repo>-wt/<id>`; no folder = next to the repository, as today
- [x] Refused with a clear reason: a relative path, a folder inside the project, a path that is a file, a folder that cannot be created or written
- [x] `coop worktree` uses it; existing worktrees keep working (their path is in the task file)
- [x] Server: read and set it (token), with the free space of the chosen and the default disk
- [x] Web: a "Worktree location" setting on Dispatch with the resulting path, the free space and "Use the default"; PL and EN texts; the guides mention it
- [x] Added by the owner: changing the location can move the worktrees of open tasks, with their uncommitted changes
- [x] Added by the owner: buttons on the page remove a finished worktree, and all unused ones; nothing uncommitted, open or in use is ever removed

## Definition of done (besides the common one)

- Test: set the folder through the API, run `coop worktree` → the worktree is there, the task file has that path, and merging removes it
- Sabotage: the "inside the project" rule and the lookup in `coop worktree` → tests fail

## Log (author)

Branch `feat/worktree-location`, worktree `C:\dev\CooperationAI-wt\CA-45`, base `006c23c`.

While the task was in work the owner added: move worktrees that already exist, and buttons that remove finished worktrees one by one or all unused ones. All of it is one panel and one core module, so it stayed in this task (scope and `files` updated).

### Decisions
- **Location** (`packages/core/src/config/worktrees.ts`): `worktreesDir` of the project's entry in the machine registry. Worktrees go to `<folder>/<repo>-wt/<id>`, so projects can share a folder. Refused: relative path, control characters, inside the project (also through a link or junction), a file, a missing drive, a folder that cannot be written (tried with a small file), a project that is not connected.
- **List** (`packages/core/src/worktrees/manage.ts`): worktrees git knows, plus folders in the worktree folders that git no longer knows ("leftovers"). Every kept one has its reason: open task, uncommitted changes, running agent, git lock, commits on no branch, leftover with files.
- **Remove**: only paths from that list, checked again right before, `git worktree remove` without `--force`. Branches are never deleted. "All unused" = merged tasks and leftovers; a worktree without a task can be removed only one by one.
- **Move**: `git worktree move` cannot cross drives, so: copy without `node_modules` (its links hold full paths) → `git worktree repair` → compare HEAD, branch and `git status` → task file → delete the old folder. Any problem before that puts the old place back. Only worktrees of open tasks move; merged ones are for "Remove". Agents started in a chat are not visible to the server, so the page says to close them first.
- Moves and removals run one at a time per project (409 otherwise); all changes need the per-run token.

### Found along the way
`git worktree remove` on Windows leaves the folders of `node_modules` behind (it does not enter junctions), so every merge from the page left an empty folder tree. `mergeTask` now deletes what is left; the junctions' targets are not touched (tested). The 44 leftovers of this repository hold 0 files.

### Tests
- `manage.test.ts` (7, real git): location rules; list and "remove all unused" with merged, open, dirty, busy, leftover, leftover with a file and task-less worktrees; removing one, and refusing the main checkout and any other folder; moving with changed, untracked and ignored files; a busy one and an existing target stay.
- `worktree.test.ts`: `coop worktree` in the chosen folder, the task file has the path, merging removes the whole folder including a junction.
- `server.test.ts`: token (401), refusal (409), move, list, remove one (kept) and all.
- e2e `worktrees.spec.ts` (example data): location, bad path, move, default, the question before removing, one and all, Polish.

### Sabotage (each restored)
Inside-the-project rule off; links not resolved in it; `coop worktree` ignoring the folder; leftover kept after merge; open tasks removable; busy folders removable; leftover with files removable; commits on no branch removable; move into an existing folder → each fails at least one test (9/9). The token check itself was not sabotaged here: it is the global hook, proven in CA-44; the 401s are asserted.

### Not checked
A move between two real drives (this computer has only `C:`); the code path is the same copy.

### Local checks
lint, format, typecheck, build ✔; vitest 47 files / 1105 tests ✔; Playwright 43/43 in 21.9 s.

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (antigravity, gemini)

Verdict: **done**. Reviewed `git diff main...HEAD` (commit `61ed1bd`, 25 files) against Scope, Definition of done, and `AGENTS.md`.

- `packages/core/src/config/worktrees.ts` validates worktree locations thoroughly (rejects control chars, relative paths, paths inside the project including via symlinks/junctions resolved with `realpathSync.native`, missing drives, files, and non-writable folders via a probe file; cleans up newly created empty folders on save failure).
- `packages/core/src/worktrees/manage.ts` handles listing, safe removal, and cross-drive moves cleanly: never touches the main checkout or arbitrary paths outside `listTaskWorktrees`, never uses `--force` and never deletes branches, guards busy/locked/unmerged/dirty/detached-unmerged worktrees and non-empty leftovers, copies without `node_modules` with `verbatimSymlinks` + `errorOnExist`, verifies `HEAD`/`branch`/`git status` after `git worktree repair`, and rolls back cleanly on any failure.
- `packages/core/src/merge/merge.ts` cleans up Windows `node_modules` junction leftovers after `git worktree remove` without following junctions.
- `packages/server/src/server.ts` serializes move/remove jobs per project (`worktreeJobs`, 409 on overlap), validates bodies with strict Zod schemas, and protects mutations behind the per-run token hook.
- **Checks (in `C:\dev\CooperationAI-wt\CA-45`):** full `pnpm check` (`E2E_PORT=4345`) exited 0 — lint, format:check, typecheck, vitest 47/47 files / 1105 tests, build + `bundle:web`, Playwright E2E **43/43** in 33.6 s.
- **Sabotages repeated:** disabled `isInside(realPath(dir), realPath(projectRoot))` in `packages/core/src/config/worktrees.ts:64` and `readWorktreesDir` in `packages/cli/src/worktree/worktree.ts:103` → both `manage.test.ts` (`refuses a relative path, a folder inside the project...`) and `worktree.test.ts` (`coop worktree in a chosen folder (CA-45)`) failed (`SABOTAGE_EXIT=1`); restored with `git checkout --`, `git status --short` clean.
- No blocking findings.
