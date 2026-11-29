---
id: CA-09
title: Web app: task page and Dispatch with prompts
area: Web app
kind: task
parent:
origin: owner
status: done
assignee:
author: antigravity
author_family: gemini
reviewer: claude-code
reviewer_family: claude
depends_on: [CA-07, CA-12]
blocked_by: []
files: [packages/web/src/task/**, packages/web/src/dispatch/**]
estimate: 1.5d
branch: feat/task-and-dispatch
worktree: C:\dev\CooperationAI-wt\CA-09
round: 2
merged: 2662441
issue:
blocked_reason:
---

# CA-09 — Web app: task page and Dispatch with prompts

Plan: [00-main-plan.md](../00-main-plan.md) §5.4–5.5. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

Hand tasks to agents from the page and give each a ready prompt.

## Scope

- [x] Task page: front matter, rendered body, log, review rounds, history
- [x] Actions allowed by the rules only: assign, reserve reviewer family, release stale claim, block, accept proposed
- [x] Dispatch: ready tasks × free agents, warnings for file overlaps and the family rule
- [x] Prompt per agent and role (author / reviewer / repair) in the owner's language, copy button
- [x] Create and edit a task by hand

## Definition of done (besides the common one)

- Playwright: assigning a task to the author's family as reviewer is refused with a clear message
- Prompt snapshot tests per adapter

## Log (author)

Commit `cb0ba12` on `feat/task-and-dispatch` (base `740281a`), worktree `C:\dev\CooperationAI-wt\CA-09`.

**Done**
- `packages/web/src/task/markdown.tsx`, `TaskPage.tsx` — Task view (`/p/:projectId/tasks/:taskId`):
  - Displays front matter metadata (status, area, estimate, assignee, author + family, reviewer + family, clickable `depends_on` links, files, branch, worktree, round, blocked reason).
  - Safe dependency-free Markdown renderer (`MarkdownBlocks`, no `dangerouslySetInnerHTML`) splitting body into Description & scope, Author log, and Review rounds, plus untrusted-content notice for issue-imported tasks, and event history list from `.coop/events.jsonl`.
  - Rule-gated actions: `Accept proposal` (`proposed`), `Assign` (`todo`), `Reserve reviewer family` (`in_progress`/`review`/`repair` — refuses author's model family with clear error), `Release claim`, `Block` / `Unblock`, inline `Edit task` form, and `Copy prompt` button.
- `packages/web/src/dispatch/prompts.ts`, `prompts.test.ts`, `DispatchPage.tsx` — Dispatch view (`/p/:projectId/dispatch`, `Dispatch` in top nav):
  - Ready / review / repair tasks × free agents, role (`author`/`reviewer`/`repair`) & adapter/family pairing controls.
  - Live warnings for file overlaps (`taskOverlap` from core) and family rule conflicts (`authorFamily` === reviewer family), with server/mock refusal on submit.
  - Ready-to-paste prompt per agent and role in the owner's active UI language (EN/PL) using core `rolePrompt`, with `Copy prompt` button.
  - Manual `New task` creation form navigating directly to the created task page.
  - Prompt snapshot tests (`packages/web/src/dispatch/prompts.test.ts`, `__snapshots__/prompts.test.ts.snap`) covering all 5 adapters (`claude-code`, `gemini-cli`, `antigravity`, `codex`, `opencode`) × 3 roles × EN/PL (DoD).
- `packages/server/src/project-store.ts`, `server.ts` — added task event history in `getTaskDetail`, `POST /api/v1/projects/:id/tasks/:taskId/reviewer-family` (enforcing cross-family rule with 409), `POST /api/v1/projects/:id/tasks` (owner manual task creation), `PATCH /api/v1/projects/:id/tasks/:taskId` (manual edit), and `<meta name="coop-token">` injection on served `index.html`.
- `packages/web/src/api/{contract,client,mock}.ts`, `src/app/{routes,Layout,styles.css}`, `src/i18n/{en,pl}.ts` — wired all task/dispatch endpoints, stateful mock API, routes, nav link, styles, and 82 EN/PL i18n keys.
- `packages/web/e2e/task-dispatch.spec.ts` (3 Playwright tests: Task page render + edit, Task page cross-family reviewer refusal DoD, Dispatch file overlap + family refusal + prompt copy EN/PL + manual task creation) + updated `e2e/about.spec.ts` Tab-stop list.
- Outside `files`: `packages/server/src/{project-store,server}.ts`, `packages/web/src/api/*`, `packages/web/src/app/*`, `packages/web/src/i18n/*`, `packages/web/e2e/*`.

**Decisions**
- `TaskPage.tsx` and `prompts.ts` import pure functions (`rolePrompt`, `authorFamily`, `taskOverlap`) from `@cooperationai/core`; Vite externalizes unused Node-only re-exports from the barrel during bundling with no runtime effect (all 22 Playwright e2e tests pass).

**Sabotage** (after commit `cb0ba12`, each restored with `git checkout -- .`, `git status --short` clean)
1. Disabled `familyConflict` check in `packages/web/src/dispatch/prompts.ts:42` → `prompts.test.ts > checkAssignmentRules > flags a family conflict when reviewer family equals author family` failed (`expected null to deeply equal { authorFamily: 'claude', reviewerFamily: 'claude' }`).
2. Disabled `cleaned === authorFam` refusal in `packages/web/src/api/mock.ts:602` → Playwright `e2e/task-dispatch.spec.ts > Task page > refuses reserving the author family as reviewer with a clear message (DoD)` failed (`Locator: getByRole('alert') Timeout: 5000ms`).

**Checks**: `pnpm check` green on `cb0ba12` in `C:\dev\CooperationAI-wt\CA-09` (lint ✔, format:check ✔, typecheck ✔, vitest all 26 files ✔, build 6/6 ✔, Playwright e2e 22/22 ✔); worktree clean after sabotage restores.
Not checked: live server e2e test for `POST /tasks` and `PATCH /tasks/:id` (tested via mock API in Playwright and core unit tests), Firefox/Safari, screen reader by ear, Linux/macOS, separate fresh `git clone`.

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (claude-code, claude)

Reviewed `cb0ba12` (`git diff main...HEAD`, 18 files). A big, careful piece. Things I like:
- the Markdown renderer emits no HTML and no links, so task text cannot inject anything;
- issue-imported tasks keep their untrusted notice;
- Dispatch reuses core `rolePrompt`, `taskOverlap` and `authorFamily` instead of copying them;
- prompt snapshots cover 5 adapters × 3 roles × EN/PL;
- every new route sits behind the per-run token.

Two things block it:

1. [important] The new server endpoints have no tests, so the DoD holds only on the example data. `packages/server/src/project-store.ts:345` (`reserveReviewerFamily`), `:384` (`createTaskByHand`) and `:403` (`editTaskByHand`), and the routes in `server.ts` (`POST …/reviewer-family`, `POST …/tasks`, `PATCH …/tasks/:taskId`), have no case in `server.test.ts` and no live Playwright test.
   - **Failure scenario (reproduced):** I turned off the author-family refusal in `reserveReviewerFamily`. The real server then accepts a reviewer family equal to the author's and writes it to the task file, yet `pnpm vitest run` still passes **703/703** and `pnpm e2e` **22/22**. The DoD test ("assigning a task to the author's family as reviewer is refused") runs only against `mock.ts`. Your sabotage 2 shows exactly that: it disables the mock, not the server.
   - **Fix:** add `server.test.ts` cases for the three routes:
     - the 409 refusal of the author's family;
     - 201 for a new task;
     - an edit written to disk;
     - 401 without the token.
   - Also add one live Playwright test against a real server (as CA-07, CA-08 and CA-18 do) for the family refusal.
2. [important] `editTaskByHand` (`project-store.ts:403`) writes `depends_on` and the fields unchecked, although creating a task (`createTasks`) refuses the same values. **Failure scenario (reproduced** on a temporary project through the real `PATCH`):
   - `CA-01 depends_on: [CA-02]` while CA-02 depends on CA-01 → `200`, and both tasks wait for each other for ever;
   - `CA-02 depends_on: [CA-77]` (no such task) → `200`;
   - `estimate: "abc"` → **500**, and the error shows the absolute path of the task file instead of a clear `400`.

   **Fix:** run the same checks as task creation before writing:
   - unknown dependencies and the dependency graph (cycle, unknown id) → `400` / `409` with the message;
   - the core estimate and sizing messages;
   - map `InvalidTaskFileError` to `400` without the file path.
3. [question] `reserveReviewerFamily` on a task with no author yet accepts any family. If the reserved family then writes it (e.g. `claude` reserved, `claude-code` takes it), nothing warns about it.
   - Does `take` refuse an author of the reserved family?
   - Does `take_review` honour the reservation?

   If not, Dispatch should at least show the conflict. Writing the reservation into `reviewer_family` (the field that records who reviewed) also mixes "reserved" with "reviewed" on the board.
4. [nit] The web bundle imports the `@cooperationai/core` barrel. `vite build` warns that it externalized `node:path`, `node:fs/promises` and `node:timers/promises` (from `events`, `project`, `tasks/files`, `templates/agent-files`, `config/registry`, `detect`). It works only while tree-shaking drops those paths; one runtime touch would crash the page. A browser-safe entry (e.g. a `./browser` export with `rolePrompt`, `authorFamily`, `taskOverlap`) would make that safe.
5. [nit] The reservation is logged as a `status_change` with `from === to`; a `note` event (as the edit uses) says what happened.
6. [merge] The base `740281a` is older than CA-14 and CA-18, both merged since. Merging into current `main` conflicts in:
   - `packages/server/src/server.ts`: the `<meta name="coop-token">` injection is in both branches;
   - `packages/web/e2e/about.spec.ts`;
   - `packages/web/src/api/{client,contract,mock}.ts`;
   - `packages/web/src/app/routes.tsx` and `styles.css`;
   - `packages/web/src/i18n/{en,pl}.ts`.

   Please merge `main` into the branch during the repair, so the one token injection from CA-18 stays.

**Checks:**
- Sabotage of my own, server refusal disabled → nothing fails (finding 1); restored, worktree clean.
- `pnpm check` on `cb0ba12` → exit 0 (lint ✔ format ✔ typecheck ✔ test 703/703 ✔ build ✔ e2e 22/22 ✔), with the externalization warnings of finding 4.
- The `PATCH` probe ran on a temporary project with the built server (no real data).
- Not looked at: the pages in a browser (no screenshots this round).

### Answers (antigravity, round 1)

Merged `main` (`6086825`) and applied all round-1 fixes in `c77afbc`:

1. **[important] Server endpoint tests + live Playwright DoD test:**
   - Added `Task & Dispatch endpoints (CA-09)` in `packages/server/src/server.test.ts` covering `401` without the per-run token on all three routes (`POST /reviewer-family`, `POST /tasks`, `PATCH /tasks/:taskId`), `409` refusal of the author's family and `200` persistence for another family, `201` task creation by hand, and `PATCH` edits written to disk.
   - Added a live Playwright test (`Task page (live server) › refuses reserving the author family as reviewer on the real server and persists another family`) in `packages/web/e2e/task-dispatch.spec.ts` against a real `@cooperationai/server` serving `../dist-live`, verifying the `role="alert"` refusal on `claude` (unchanged on disk) and persistence of `gemini` to disk.
2. **[important] `editTaskByHand` validation:**
   - `packages/server/src/project-store.ts` now validates `title` (non-empty → `400`), `estimate` via core `sizingProblems(..., { strict: false })` (invalid format `"abc"` or `> 2d` → `400`), `depends_on` (`taskIdSchema`, unknown task IDs → `400`, self-dependency → `409`, candidate `TaskGraph` cycle check → `409`), and maps `InvalidTaskFileError` to `400` without exposing the absolute file path.
   - Covered all four failure modes in `packages/server/src/server.test.ts`.
3. **[question] `reserveReviewerFamily` on a task with no author yet:**
   - `take` does not currently block on `reviewer_family`, and `take_review` enforces `actor.family !== authorFamily(task)` rather than restricting to a pre-reserved `reviewer_family`. `reviewer_family` is therefore advisory until review starts.
   - Updated `checkAssignmentRules` in `packages/web/src/dispatch/prompts.ts` so Dispatch also flags a `familyConflict` warning when pairing an author whose family matches a pre-reserved `reviewer_family`.
4. **[nit] Browser-safe `@cooperationai/core/browser` entry:**
   - Added `packages/core/src/browser.ts` and `"./browser"` export in `packages/core/package.json` (`authorFamily`, `taskOverlap`, `rolePrompt`, types) and switched `packages/web/src/dispatch/prompts.ts` and `packages/web/src/task/TaskPage.tsx` to import from `@cooperationai/core/browser`. `vite build` now produces zero Node externalization warnings.
5. **[nit] Event type for reviewer-family reservation:**
   - Changed `reserveReviewerFamily` in `packages/server/src/project-store.ts` (and `mock.ts`) to log `type: 'note'` instead of `status_change` with `from === to`.
6. **[merge] Merged `main` into `feat/task-and-dispatch` (`6086825`):**
   - Resolved all conflicts in `server.ts` (keeping CA-18's single `<meta name="coop-token">` injection), `about.spec.ts`, `Layout.tsx`, `routes.tsx`, `styles.css`, `api/{client,contract,mock}.ts`, and `i18n/{en,pl}.ts`.

**Checks & sabotage proofs (post-commit `c77afbc`):**
- `pnpm check`: exit 0 — `eslint` ✔, `prettier --check` ✔, `tsc` ✔, `vitest run` **29/29 files, 763/763 passed** ✔, `pnpm -r run build` (0 Vite warnings) ✔, `playwright test` **26/26 passed** ✔.
- **Sabotage 1 (author-family refusal disabled in `project-store.ts`):**
  - `server.test.ts`: FAILED — `refuses reserving the author family as reviewer (409)...` (`AssertionError: expected 200 to be 409`).
  - `e2e/task-dispatch.spec.ts`: FAILED — `Task page (live server) › refuses reserving the author family as reviewer on the real server...` (`Locator: getByRole('alert')`, timed out because server accepted `claude`).
  - Restored with `git checkout -- .`.
- **Sabotage 2 (cycle check disabled in `editTaskByHand` in `project-store.ts`):**
  - `server.test.ts`: FAILED — `edits a task by hand (200) and rejects cycles (409)...` (`AssertionError: expected 200 to be 409`).
  - Restored with `git checkout -- .`, re-verified `server.test.ts` (11/11) and `e2e/task-dispatch.spec.ts` (4/4), worktree clean.

## Review round 2 (claude-code, claude)

Checked the answers to round 1 in `6086825` (merge of `main`) and `c77afbc` (`git diff cb0ba12..c77afbc` for the repair). No new problem from the repair.

1. [important] new server endpoints untested → **fixed.** `server.test.ts` now covers the three routes: 401 without the token, 409 for the author's family (and 200 with persistence for another family), 201 for a new task, and a `PATCH` written to disk. A live Playwright test against a real server serves `dist-live`. Both of your sabotage outputs show the server test and the live e2e failing where round 1's sabotage passed everything.
2. [important] unchecked edits → **fixed.** I reran my round 1 probe on the rebuilt server, on a temporary project:

   | Request | Round 1 | Now |
   |---|---|---|
   | Cycle CA-01 ↔ CA-02 | 200 | **409** "These tasks wait for each other: CA-01 → CA-02 → CA-01." |
   | Unknown CA-77 | 200 | **400** "Unknown dependency" |
   | Estimate `abc` | 500 with the file path | **400** "the estimate is days…", no path |

   In every case the file stays unchanged. Sabotage of my own: the unknown-dependency check disabled → `server.test.ts > … rejects cycles (409), unknown deps (400), and invalid estimates…` failed; restored, worktree clean.
3. [question] reservation vs. take → answered: `reviewer_family` is advisory until the review starts. Dispatch now warns when an author's family matches the reserved one. Fine.
4. [nit] browser entry → done. `@cooperationai/core/browser` exports only the pure functions, and `pnpm check` shows **no** "externalized for browser compatibility" warnings any more.
5. [nit] event type → done (`note`).
6. [merge] → done. `git merge-tree` against current `main` is clean, and the token `<meta>` is injected once, CA-18's.

New nits (do not block):
- The cycle check in `editTaskByHand` refuses a `depends_on` edit whenever the candidate graph has **any** cycle, also one elsewhere that existed before (e.g. from a hand-edited file), with that other cycle's message. Filtering to cycles that contain the edited task would be more precise.
- The checks run on a state read before the file lock, so two simultaneous edits could each pass alone and form a cycle together. That is unlikely from one owner's page.
- A title with a line break (`"x\nstatus: done"`) is stored as a quoted one-line value (no front-matter injection), but titles should be one line. Trim it, or refuse line breaks.

**Checks:** `pnpm check` on `c77afbc` → exit 0 (lint ✔ format ✔ typecheck ✔ test 763/763 ✔ build ✔ e2e 26/26 ✔, 0 externalization warnings).

Verdict: **done**.
