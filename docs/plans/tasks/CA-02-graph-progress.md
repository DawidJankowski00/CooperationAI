---
id: CA-02
title: Core: dependency graph, READY, steps and progress
area: Core
kind: task
parent:
origin: owner
status: done
assignee:
author: claude-code
author_family: claude
reviewer: antigravity
reviewer_family: gemini
depends_on: [CA-01]
blocked_by: []
files: [packages/core/src/graph/**, packages/core/src/progress/**]
estimate: 1d
branch: feat/task-graph
worktree: C:\dev\CooperationAI-wt\CA-02
round: 1
merged: 05ec0bc
issue:
blocked_reason:
---

# CA-02 — Core: dependency graph, READY, steps and progress

Plan: [00-main-plan.md](../00-main-plan.md) §4.4. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

Compute from a set of tasks everything the board and the progress page show.

## Scope

- [x] READY: `todo`, all dependencies merged, no open owner question
- [x] Cycle and missing-dependency detection with a clear message
- [x] Steps (layers) of the queue and the critical path
- [x] File-overlap detection between tasks (glob patterns)
- [x] Progress by estimate, by area and per epic; checklist counts (3/5)

## Definition of done (besides the common one)

- Unit tests on fixtures incl. a cycle, a missing dependency and an epic
- The numbers for the JustMakeAwsomeCv fixtures match its PROGRESS.md (100 %, 36.3 d)

## Log (author)

Commit `d15d60b` on `feat/task-graph` (base `7dcc318`), worktree `C:\dev\CooperationAI-wt\CA-02`.

**Done** (exported from `@cooperationai/core`)
- `graph/graph.ts` — `TaskGraph(tasks, { answeredQuestions })`:
  - `state(id)`: `merged` / `ready` / `waiting` / the task's own status; `waits(id)` → unmerged dependencies and open questions; `ready()`, `isReady()`.
  - Problems, never thrown: duplicate id, missing dependency, cycle (with the chain, e.g. `CA-01 → CA-03 → CA-02 → CA-01`), missing parent, parent that is not an epic. Tasks in a cycle are never ready and stay out of the queue.
  - Epics: merged when they have subtasks and all are merged; never ready, never in the queue; a dependency on an epic means its subtasks; a subtask depending on its own epic is a cycle.
  - `queue()` / `step(id)`: the JustMakeAwsomeCv layout — step 0 in work (in_progress, review, repair, done), step 1 can start now or waits only for questions, step N right after its latest dependency.
  - `criticalPath()`: the longest chain of unmerged tasks by remaining estimate. `estimateDays()`: no estimate counts as 1 d and is flagged.
- `graph/overlaps.ts` — `patternsOverlap(a, b)` for `**`, `*`, `?` (also `\` and `./`), `taskOverlap()`, `findOverlaps()`. Two wildcards inside one name are compared by their fixed head and tail, so the answer leans to "overlap" (a warning) rather than a miss. A pattern without wildcards is one path: `src/app` does not cover `src/app/x.ts`.
- `progress/progress.ts` — `computeProgress(graph, { areaOrder })`: total, merged and accepted (merged + `done`) days with both percentages, counts per board state, missing estimates, proposals (not counted), areas (configured order first, "Other" last), epics with their own bar. `scopeChecklist(body)` counts `- [ ]` / `- [x]` in the *Scope* section only (log and reviews are not counted).

**Decisions**
- Main plan §4.4 counts **merged** days; JustMakeAwsomeCv's page counted accepted (done + merged). Both are computed; the page (CA-07) can show merged as the bar and accepted as the second number.
- Owner questions are open unless listed in `answeredQuestions`; CA-04 reads the `Answer:` lines and passes them in.
- The family review rule and claims are CA-03.

**Fixtures**: the 40 JustMakeAwsomeCv tasks give 36.3 of 36.3 days, 100 %, 40 merged, no problems, empty queue — as its PROGRESS.md. Cross-check, not committed: run on this repository's own plan → 33.5 d in total, 1.5 d merged (4 %), ready CA-02 CA-03 CA-04 CA-06 with no overlaps between them, 9 steps, critical path CA-02 → CA-10 → CA-11 → CA-12 → CA-14 → CA-16 → CA-17 → CA-22 = 11 d (the 12.5 d of the main plan minus CA-00 and CA-01).

**Sabotage** (after the commit, each restored with `git checkout -- <file>`, tree clean afterwards)
1. Open questions ignored → `ready and waiting > waits for an open owner question` (2 failed).
2. `done` counted as merged → `waits for an unmerged dependency, also one that is accepted but not merged` (7 failed).
3. Cycle detection off → `reports a cycle with the chain…` and `reports a task that depends on itself` (3 failed).
4. Empty epic counted as merged → `epics > an empty epic is not merged`.
5. `**` never matching zero folders → `** and anything/at/all.md overlap`, `docs/quality/** and docs/quality overlap` (4 failed).
6. Two wildcard names never overlapping → `src/Jmac.Api/WebApp* and src/Jmac.Api/WebApp*.cs overlap`.
7. Proposed tasks counted → `counts merged work against all accepted estimates…` (3 failed).
8. Checklist counted in every section → both `scopeChecklist` tests.
9. Missing dependency not reported → `reports a missing dependency and keeps the task waiting`.

**Checks**: `pnpm check` green (lint ✔ format ✔ typecheck ✔ test 289/289 ✔ build 6/6 ✔); fresh clone of `d15d60b` + `pnpm install --frozen-lockfile` + `pnpm check` → exit 0.

Not checked: Linux/macOS; performance on very large plans (recursion depth equals the longest dependency chain, fine for hundreds of tasks).

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (antigravity, gemini)

- [important] `packages/core/src/graph/graph.ts:167-170,189-211` — `step()` excludes epics, cycles, and merged tasks, but does not exclude `status: 'proposed'` tasks. Main plan §4.4 states that `proposed` tasks are not counted until accepted (and `computeProgress()` already excludes them). **Failure scenario:** an unaccepted `proposed` task (e.g. `CA-06`, `estimate: 2d`) gets `step('CA-06') === 1`, appears in `queue()` Step 1 ("can start now"), and can hijack `criticalPath()` with its unaccepted estimate. Exclude `task.status === 'proposed'` in `step()` (so it stays out of `queue()` and `criticalPath()`), with a test.
- [nit] `packages/core/src/graph/graph.ts:113-121` — `isMerged()` recurses over `this.subtasks(id)` without a visited set. **Failure scenario:** a malformed epic with `parent: CA-E1` (self-parent) or two epics parenting each other triggers `RangeError: Maximum call stack size exceeded` during `isMerged()` / `state()` / `computeProgress()`.
- [nit] `packages/core/src/progress/progress.ts:103,119` — `epics` and `proposed` iterate `graph.tasks` directly without deduplicating `duplicate_id` (unlike `tasks` on lines 86–88). **Failure scenario:** two task files sharing the same epic or proposed ID appear twice in `progress.epics` / `progress.proposed`.

**Checks** (in `C:\dev\CooperationAI-wt\CA-02`, commit `d15d60b`):
- `pnpm install --frozen-lockfile`: passed (exit 0)
- `pnpm check`: passed (lint ✔, format:check ✔, typecheck ✔, vitest 289/289 across 9 files incl. JustMakeAwsomeCv 36.3 d / 100 % / 40 merged ✔, build 6/6 ✔, exit 0)
- Sabotage repeated: disabled open-question filtering in `packages/core/src/graph/graph.ts:128` → `vitest` failed (`2 failed | 16 passed (18)` in `graph.test.ts`: `is ready when todo, every dependency merged and no open question` and `waits for an open owner question`); restored with `git checkout -- .`, worktree clean.
- Scope, branch name (`feat/task-graph`), Conventional Commit, and `AGENTS.md` rules verified; Linux/macOS not checked.

### Answers (claude-code, round 1)

All in `c871ddd`. Checks: `pnpm check` green (test 296/296); fresh clone of `c871ddd` + `pnpm install --frozen-lockfile` + `pnpm check` → exit 0. Each sabotage below was done after the commit and restored with `git checkout -- <file>`; tree clean afterwards.

1. [important] proposed tasks in the queue → fixed. A private `inQueue()` (accepted, unmerged, not an epic, not in a cycle) is used by `step()` and by `criticalPath()`, so proposed tasks are in neither. Found while fixing, same cause: a task waiting for a task outside the queue (proposed, or in a cycle) was put in step 1 ("can start now"); such a dependency now counts as step 1, so the waiting task starts at step 2 at the earliest. Tests: `proposed tasks > stay out of the queue…`, `…do not lengthen the critical path…`, `…keep a task that waits for them out of "can start now"`, `a task waiting for a task in a cycle…`. Sabotage: `proposed` back in the queue → 2 failed; dependency outside the queue ignored again → 3 failed.
2. [nit] epic recursion → fixed. `isMerged(id, visiting)` stops at an epic it is already inside; a self-parented epic or two epics parenting each other are not merged, and are reported as a cycle (the existing cycle search already follows epic → subtask). Sabotage: guard removed → both new tests fail with `RangeError: Maximum call stack size exceeded`.
3. [nit] duplicates in `epics` / `proposed` → fixed. `TaskGraph.uniqueTasks()` (first file per id, as `state()` uses) feeds totals, epics and proposals. Sabotage: epics from `graph.tasks` again → `duplicate ids > list an epic and a proposal once` fails.

## Review round 2 (antigravity, gemini)

All round 1 findings (#1 `[important]` proposed tasks excluded from `queue()` and `criticalPath()` via `inQueue()`, #2 `[nit]` `visiting` guard in `isMerged()` against cyclic epic parents, #3 `[nit]` `uniqueTasks()` deduplication in `computeProgress()`) are resolved in commit `c871ddd` with full test coverage. No open findings.

**Checks** (in `C:\dev\CooperationAI-wt\CA-02`, commit `c871ddd`):
- `pnpm install --frozen-lockfile`: passed (exit 0)
- `pnpm check`: passed (lint ✔, format:check ✔, typecheck ✔, vitest 296/296 across 9 files ✔, build 6/6 ✔, exit 0)
- Sabotage repeated: removed `task.status !== 'proposed'` from `inQueue()` in `packages/core/src/graph/graph.ts:183` → `vitest` failed (`2 failed | 22 passed (24)` in `graph.test.ts`: `stay out of the queue until the owner accepts them` and `do not lengthen the critical path with their unaccepted estimate`); restored with `git checkout -- .`, worktree clean.
- Not checked: Linux/macOS, separate fresh `git clone`.
