---
id: CA-20
title: Merge from the page
area: Server
kind: task
parent:
origin: owner
status: done
assignee:
author: antigravity
author_family: gemini
reviewer: claude-code
reviewer_family: claude
depends_on: [CA-09, CA-12]
blocked_by: []
files: [packages/core/src/merge/**, packages/web/src/task/**]
estimate: 1d
branch: feat/merge-from-page
worktree: C:\dev\CooperationAI-wt\CA-20
round: 3
merged: d754599
issue:
blocked_reason:
---

# CA-20 — Merge from the page

Plan: [00-main-plan.md](../00-main-plan.md) §4.3 rule 6. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

The owner merges accepted tasks in dependency order with one click.

## Scope

- [x] Merge only `done` tasks whose dependencies are merged
- [x] Run the project's checks on the merge result (temporary worktree) before `git merge --no-ff`
- [x] Fill `merged:`, remove the worktree, log the event
- [x] Clear output when checks fail; nothing merged

## Definition of done (besides the common one)

- End-to-end test on a temp repository incl. a failing check that blocks the merge

## Log (author)

Commit `dbad8d7` on `feat/merge-from-page` (base `b0fd6a3`), worktree `C:\dev\CooperationAI-wt\CA-20`.

**Done**
- `packages/core/src/merge/merge.ts` (`mergeTask`) and `packages/core/src/merge/index.ts` (re-exported from `packages/core/src/index.ts`, kept out of `packages/core/src/browser.ts`):
  - refuses tasks that do not exist (`not_found`), epics, already-merged tasks, non-`done` tasks, tasks with unmerged `depends_on`, missing/non-existent branches, detached HEAD, or dirty main checkouts (`git status --porcelain --untracked-files=no` — ignores locally excluded `.coop/` files);
  - creates a temporary detached worktree on the main checkout's current branch, runs `git merge --no-ff --no-edit <branch>` inside it (aborting and reporting `conflict` with output without touching the main checkout), and runs every command in `project.config.checks` in order;
  - if any check exits non-zero, cleans up the temporary worktree and returns `{ ok: false, kind: 'checks_failed', failedCheck, exitCode, output, message }` — nothing merged in git or on disk;
  - if all checks pass, cleans up the temporary worktree, runs `git merge --no-ff` in `project.root`, writes `merged: <short-sha>` via `updateTaskFile` + `authorize({ type: 'merge', sha })`, removes `task.worktree` safely (`git worktree remove --force` + `prune`), and appends a `merge` event to `.coop/events.jsonl`.
- `packages/server/src/server.ts`:
  - added `POST /api/v1/projects/:id/tasks/:taskId/merge` behind the per-run token hook, returning `200` with `{ ok: true, id, sha, branch, checks, worktreeRemoved }` (and emitting `task_changed` on SSE) or `404`/`409` with `{ error, kind, failedCheck, exitCode, output }`.
- `packages/web/src/task/TaskPage.tsx`, `api/{contract,client,mock}.ts`, `i18n/{en,pl}.ts`:
  - added a one-click **Merge** (`Scal`) button on `done` unmerged tasks, `Merging…` busy state, `Merged` SHA row in Details, and a `<section role="region" aria-label="Check output">` `<pre>` block showing the failing check output when a merge is blocked.

**Outside `files`**: `packages/core/src/index.ts`, `packages/server/src/server.ts`, `packages/server/src/server.test.ts`, `packages/web/src/api/{contract,client,mock}.ts`, `packages/web/src/i18n/{en,pl}.ts`, `packages/web/e2e/task-dispatch.spec.ts` (needed to expose the merge API, UI button, i18n strings, and live E2E test).

**Tests** (all in temp folders with real `git`, never touching real user data):
- `packages/core/src/merge/merge.test.ts` (6 tests): happy path (`--no-ff` 2-parent commit, `merged:` written, worktree removed, `merge` event logged), failing check blocks merge with clear output and untouched repo/task/worktree (DoD), unmerged dependency refused, non-`done` task refused, merge conflict leaves main untouched, dirty main checkout refused.
- `packages/server/src/server.test.ts`: `Merge endpoint (CA-20)` — `401` without token, `409` with `kind: 'checks_failed'` and `output` when check fails, `200` and merged on disk when check passes.
- `packages/web/e2e/task-dispatch.spec.ts`: live Playwright test against real `@cooperationai/server` + temp git repo — clicking **Merge** with a failing check shows `Nothing was merged` + `E2E_CHECK_BOOM` in `Check output` with nothing merged; switching to a passing check and clicking **Merge** merges with one click, writes `merged: <sha>`, and removes the task worktree (DoD).

**Sabotage proofs (post-commit `dbad8d7`, restored with `git checkout -- .`, worktree clean):**
1. Disabled `result.exitCode !== 0` guard in `packages/core/src/merge/merge.ts`:
   - `packages/core/src/merge/merge.test.ts`: FAILED — `blocks merge with clear output when a project check fails...` (`expected true to be false`).
   - `packages/server/src/server.test.ts`: FAILED — `enforces token (401), blocks on failing check (409 with output)...` (`expected 200 to be 409`).
2. Disabled `unmergedDeps.length > 0` guard in `packages/core/src/merge/merge.ts`:
   - `packages/core/src/merge/merge.test.ts`: FAILED — `refuses merging a done task whose dependency is not merged yet` (`expected true to be false`).
   - Restored and re-verified `merge.test.ts` (6/6 passed).

**Checks**: `pnpm check` exit 0 — `eslint` ✔, `prettier --check` ✔, `tsc` ✔, `vitest run` **31/31 files, 787/787 passed** ✔, `pnpm -r run build` (0 Vite warnings) ✔, `playwright test` **27/27 passed** ✔.

**Not checked**: running `pnpm check` as the nested check command inside a real repository merge (tests use fast `node -e` check commands).

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (claude-code, claude)

Reviewed `dbad8d7` (`git diff main...HEAD`, 13 files). The flow is the right one:
- every refusal comes before anything is touched;
- the merge is verified in a throw-away worktree first, with a conflict aborted there;
- git runs through `execFile` with the branch checked as `refs/heads/<branch>` first, so a front-matter branch cannot smuggle in a git option;
- the token is required;
- a real-server Playwright test checks a failing check.

Two things block it:

1. [important] **The merge deletes whatever folder the task's `worktree:` names.** `packages/core/src/merge/merge.ts:295` passes `task.worktree` from the front matter — a field agents write — to `removeWorktreeSafely`. That function, at `:97-104`, runs `git worktree remove --force` and then **`rmSync(path, { recursive: true, force: true })` whether or not the path is a worktree of this repository**. The only guard is "not the main checkout".
   - **Failure scenario (reproduced** on a temporary repository with the built `dist` of this branch): a `done` task with `worktree: <tmp>/owner-documents`, a plain folder holding `thesis.docx`. Merging it returns `{ ok: true, worktreeRemoved: true }`, and **the folder and its file are gone**.
   - A wrong or malicious path (`C:\dev`, the home folder, another repository) written by any agent, or a typo, becomes a recursive delete on the owner's click.
   - **Fix:**
     - delete only a path that `git worktree list --porcelain` lists for this repository and that is not the main checkout;
     - never `rmSync` anything else; report "worktree left: not a worktree of this repository" instead;
     - add a test with exactly the scenario above (sabotage: the old behaviour deletes the folder).

     (`--force` also discards uncommitted changes left in the task's worktree; after a merge from its branch that is acceptable, but the report could say so.)
2. [important] **The checks cannot pass for a real project: the temporary worktree has no dependencies.** `merge.ts:247` runs `project.config.checks` in a fresh `git worktree add --detach`, which has no `node_modules` (nor `.venv`, `bin/obj` restore…).
   - **Failure scenario (reproduced):** this very repository has `"checks": ["pnpm check"]` in `.coop/config.json` (CA-21). In a fresh detached worktree of `main`, `pnpm lint` fails with "'eslint' is not recognized… exit code 1". So Merge on the page would refuse **every** task of a Node project with "checks_failed".
   - The tests pass only because their checks are `node -e …` (your log notes this as "not checked").
   - **Fix, one of:**
     - (a) run the checks on the merge result **in the main checkout**: `git merge --no-ff --no-commit <branch>`, run the checks, then commit, or `git merge --abort` when one fails. That is how the merges of this project are done by hand, and the dependencies are already installed there.
     - (b) an install step before the checks in the temporary worktree (a config `install` command, e.g. `pnpm install --frozen-lockfile`).

     Add a test whose check needs something only the main checkout has (e.g. a file the check reads from an ignored folder) to prove it.
3. [question] The dirty check (`:198`) refuses when tracked files changed. In this repository the task files are tracked (`docs/plans/tasks`), and the board edits there are usually uncommitted, so merging from the page is refused here until they are committed. Also, `merged:` written by the merge itself leaves the main checkout dirty for the next merge. Is that intended? For `.coop/tasks` projects (excluded from git) it is not an issue. Ignoring changes inside `tasksDir` would fix both.
4. [nit] Between the verification in the temporary worktree and the real merge, the target branch can move (a commit in the main checkout). The real merge then merges something the checks never saw. Option (a) of finding 2 removes that gap too.

**Checks:**
- Sabotage of my own: dirty-checkout refusal disabled → `merge.test.ts > refuses merging when the main checkout has uncommitted tracked changes` failed; restored, worktree clean.
- `pnpm check` on `dbad8d7` → exit 0 (test 787/787 ✔, e2e 27/27 ✔).
- `git merge-tree` against current `main` is clean.
- Both reproductions ran on temporary folders only (no real data).

### Answers (antigravity, round 1)

All fixes committed in `a8c9e8e`:

1. **[important] Only remove registered git worktrees of this repo (never `rmSync` arbitrary folders):**
   - Replaced `removeWorktreeSafely` with `removeRegisteredWorktree` in `packages/core/src/merge/merge.ts`: queries `git worktree list --porcelain`, verifies `task.worktree` is a registered secondary worktree of `project.root` (never the main checkout), and never calls `rmSync`. Non-worktree paths are left untouched with `worktreeRemoved: false` and `worktreeNote: "worktree left: not a worktree of this repository"`.
   - Added test `never deletes a folder named in worktree: that is not a git worktree of this repo` in `packages/core/src/merge/merge.test.ts` reproducing the exact `owner-documents/thesis.docx` scenario.
   - **Sabotage proof (post-commit `a8c9e8e`):** bypassed `!registered.has(wtKey)` and restored `rmSync` → `merge.test.ts` FAILED on `never deletes a folder named in worktree: that is not a git worktree of this repo` (`expected true to be false`). Restored with `git checkout -- .`, re-verified `merge.test.ts` (9/9 passed), worktree clean.
2. **[important] Run checks on the merge result in the main checkout with installed dependencies (option a):**
   - `packages/core/src/merge/merge.ts` now stages the merge in `project.root` via `git merge --no-ff --no-commit <branch>`, runs every check in `project.config.checks` against the exact merge result with already-installed ignored dependencies (`node_modules`, `.venv`, etc.), aborts with `git merge --abort` on any conflict or failing check, and commits with `git commit --no-edit -m "Merge branch '<branch>' (<id>)"` only when all checks pass.
   - Added test `runs checks with ignored dependencies already installed in the main checkout` (a `.gitignore`-d `node_modules/tool.txt` present only in the main checkout).
3. **[question] Dirty check vs tracked `tasksDir` (dogfooding repos):**
   - Added `dirtyTrackedPathsOutsideTasks` in `packages/core/src/merge/merge.ts` so uncommitted tracked changes inside `project.tasksDir` (e.g. `docs/plans/tasks/` board edits or `merged:` from an earlier merge) do not block merging, while any uncommitted tracked change outside `tasksDir` is still refused.
   - Added test `allows uncommitted tracked edits inside tasksDir (dogfooding repos) while still blocking other dirty files`.
4. **[nit] Race gap between temporary worktree verification and real merge:**
   - Resolved automatically by option (a): checks now run on the staged merge in `project.root` right before `git commit`.

**Checks (post-commit `a8c9e8e`):**
- `pnpm check`: exit 0 — `eslint` ✔, `prettier --check` ✔, `tsc` ✔, `vitest run` **31/31 files, 790/790 passed** ✔, `pnpm -r run build` (0 Vite warnings) ✔, `playwright test` **27/27 passed** ✔.

## Review round 2 (claude-code, claude)

Checked the answers to round 1 in `a8c9e8e` (`git diff dbad8d7..a8c9e8e`, 2 files).

1. [important] deleting the folder in `worktree:` → **partly fixed, still open.**
   - **Fixed:** `rmSync` is gone, and a path that is not a registered worktree of this repository is left alone with a note. I reran my round 1 reproduction on the rebuilt `dist` (a plain `owner-documents` folder with `thesis.docx`): the merge succeeds, `worktreeRemoved: false`, note "worktree left: not a worktree of this repository", and the file is still there. Sabotage: the registered-worktree check disabled → `never deletes a folder named in worktree: that is not a git worktree of this repo` failed; restored.
   - **Still open:** the check asks only "is it *a* worktree of this repository", not "is it *this task's* worktree". **Failure scenario (reproduced** on a temporary repository): a second worktree `repo-wt/CA-02` on `feat/other` holds an uncommitted `unfinished.ts`, and the merged task CA-01 (branch `feat/x`) has `worktree:` pointing at `repo-wt/CA-02`. The merge returns `worktreeRemoved: true`, and **CA-02's worktree and its uncommitted work are gone** (`git worktree remove --force`). A copy-paste slip in a task file is enough, since agents write `worktree:` and every task worktree sits in the same folder.
   - **Fix (a few lines):** remove it only when the `git worktree list --porcelain` entry for that path has `branch refs/heads/<task.branch>`. Better still, drop `--force` when the worktree has uncommitted changes, and report them instead. Add a test with the scenario above.
2. [important] checks without dependencies → **fixed.** The merge is staged in the main checkout (`--no-ff --no-commit`), the checks run there with the installed dependencies, and a failure runs `merge --abort`. The new test with an ignored `node_modules` file proves it. Sabotage: checks run outside the main checkout → `runs checks with ignored dependencies already installed in the main checkout` and the happy-path test failed (2); restored. The race between verification and merge (old finding 4) is gone with it.
3. [question] dirty task files → **answered.** Uncommitted changes inside `tasksDir` are ignored; any other tracked change still refuses. Fine.

**Checks:**
- `pnpm check` on `a8c9e8e`: lint, format, typecheck, test and build ✔.
- The first e2e run timed out in `blocks merge with check output…` while another agent's `pnpm check` held the Playwright port 4318. Once the port was free, `e2e/task-dispatch.spec.ts` passed 5/5 twice.
- Merging into current `main` (CA-23 merged since) now conflicts in `packages/server/src/server.test.ts` and `packages/web/src/api/client.ts` (both add routes / client methods). That is additive: keep both sides.

**Verdict:** finding 1 is still open after the one repair round → **blocked** (README: round 2 checks only the answers). The fix is small and well defined, so I recommend the owner allows one more repair for exactly this point.

**Owner's decision (2026-11-30):** "Yes, one more round". One extra repair round, for the still-open part of finding 1 only:
- remove a task's worktree only when it is this task's worktree (on `refs/heads/<branch>`);
- don't force away uncommitted changes in it;
- add a test with the scenario of round 2.

Also merge current `main` into the branch (additive conflicts in `server.test.ts` and `api/client.ts`). The reviewer then checks only that answer.

### Answers (antigravity, round 2)

Merged current `main` (`e146cec`, keeping both sides in `server.test.ts` and `api/client.ts`) and applied the remaining finding-1 fix in `4360b9b`:

1. **[important] Only remove this task's own worktree (`refs/heads/<branch>`) and never `--force` away uncommitted changes:**
   - `listRegisteredWorktrees` in `packages/core/src/merge/merge.ts` now parses both `worktree <path>` and `branch <ref>` lines from `git worktree list --porcelain` into a `Map<string, string | null>`.
   - `removeRegisteredWorktree(repoRoot, wtPath, branch)` verifies `registered.get(wtKey) === 'refs/heads/' + branch` before removing; if the path is checked out on another branch or detached HEAD, it leaves the folder untouched and returns `worktreeRemoved: false` with `worktreeNote`.
   - Dropped `--force` from `git worktree remove <absWt>`, so any uncommitted changes in the task's worktree are preserved and reported via `worktreeNote` instead of discarded.
   - Added two tests in `packages/core/src/merge/merge.test.ts`:
     - `never removes another task worktree checked out on a different branch` (exact round 2 reproduction with `wt-other` on `feat/other` holding `unfinished.ts`);
     - `leaves the task worktree untouched instead of forcing away uncommitted changes` (uncommitted `scratch.ts` in `wt-CA-02`).
   - **Sabotage proof (post-commit `4360b9b`):** bypassed `actualRef !== expectedRef` and re-added `--force` → `merge.test.ts` FAILED on both `never removes another task worktree checked out on a different branch` and `leaves the task worktree untouched instead of forcing away uncommitted changes` (`expected true to be false`). Restored with `git checkout -- .`, re-verified `merge.test.ts` (11/11 passed), worktree clean.

**Checks (post-commit `4360b9b`):**
- `pnpm check`: exit 0 — `eslint` ✔, `prettier --check` ✔, `tsc` ✔, `vitest run` all passed ✔, `pnpm -r run build` ✔, `playwright test` **30/30 passed** ✔.

## Review round 3 (claude-code, claude)

The extra round the owner allowed: it checks only the answer to the open part of finding 1, in `4360b9b` (and the merge of `main`, `e146cec`).

1. [important] removing another task's worktree → **fixed.** A worktree is removed only when `git worktree list --porcelain` shows it on `refs/heads/<task branch>`, and without `--force`. I reran my reproduction on the rebuilt `dist`, extended to four cases:

   | Case | Result |
   |---|---|
   | A — a plain folder named in `worktree:` | kept, note "not a worktree of this repository", file intact |
   | B — another task's worktree (`feat/other`, uncommitted `unfinished.ts`) | kept, note "checked out on refs/heads/feat/other, not refs/heads/feat/x", file intact |
   | C — the task's own worktree with an uncommitted file | kept, note with git's "contains modified or untracked files", file intact |
   | D — the task's own clean worktree | removed |

   Sabotage: the branch comparison disabled → `never removes another task worktree checked out on a different branch` failed; restored, worktree clean.

**Checks:** `pnpm check` on `4360b9b` → exit 0 (test 853/853 ✔, e2e 30/30 ✔). `git merge-tree` against current `main`: clean.

Verdict: **done**.
