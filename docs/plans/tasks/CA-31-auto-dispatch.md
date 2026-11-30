---
id: CA-31
title: Phase 2: auto-dispatch
area: Phase 2 — automation
kind: task
parent:
origin: owner
status: done
assignee:
author: claude-code
author_family: claude
reviewer: antigravity
reviewer_family: gemini
depends_on: [CA-30]
blocked_by: []
files: [packages/server/src/dispatch/**]
estimate: 1.5d
branch: feat/auto-dispatch
worktree: C:\dev\CooperationAI-wt\CA-31
round: 1
merged: 622851c
issue:
blocked_reason:
---

# CA-31 — Phase 2: auto-dispatch

Plan: [00-main-plan.md](../00-main-plan.md) §13. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

Ready tasks and reviews start by themselves when a matching agent is free (off by default).

## Scope

- [x] Pick tasks by step, files and family rule
- [x] Start a reviewer of another family when a task goes to review
- [x] Pause / resume; never more than one task per agent

## Definition of done (besides the common one)

- Simulation test with fake agents runs a small plan to 100 %

## Log (author)

Branch `feat/auto-dispatch`, worktree `C:\dev\CooperationAI-wt\CA-31`, base `29f5783`.

### Decisions
- **Settings** in `.coop/config.json` → `runs.auto: { enabled: false, agents: [] }` (off by default, no agent allowed by default). Pause / resume = `enabled`. The owner lists the agents (adapter ids) it may start.
- **Rules** (`packages/server/src/dispatch/plan.ts`, pure), in this order:
  1. at most `runs.maxParallel` running runs, one run per agent, one per task;
  2. reviews first, to an agent of **another family** than the author's. No reviewer is chosen when the author family is unknown. A review already taken by an agent outside the pool is left to it; a pooled reviewer keeps its task in round 2;
  3. repairs back to the task's **own author** agent only;
  4. ready tasks by step, then id, skipping any whose `files` overlap a task in work, a task with a running run, or a task started in the same round;
  5. each (task, role, round) starts once (`.coop/auto-dispatch.json`), so a run that ends without moving its task is not restarted in a loop. The owner restarts it from Dispatch.
- **It never merges** (rule 3): a task stops at `done` for the owner.
- The `RunManager` still checks everything on each start (family rule, limit, one run per task). Starts that fail are listed as errors.
- **Dispatcher** (`auto-dispatcher.ts`): a round every 5 s (`autoDispatchIntervalMs`), rounds never overlap, and everything is read under the ledger's file lock. Turning it on looks for work at once. It stops on server close before the runs are stopped.
- **API**: `GET /api/v1/projects/:id/auto-dispatch` (state, skipped agents, the last round's starts, what waits and why) and `PUT /api/v1/projects/:id/settings/auto-dispatch` (`enabled`, `agents`; per-run token).
- **Web**: an "Auto-dispatch" panel on Dispatch: agent checkboxes, Turn on / Pause, last round's starts and waiting reasons (PL/EN).
- **With CA-40** (`headlessStatus`, not on `main` yet): the pool uses `adapterSupportsHeadless`, and once CA-40 is merged `startRun` refuses unconfirmed agents (shown as errors). Whoever merges second can switch `autoDispatchPool` to `headlessStatus` so they are listed as skipped instead.

### Found by the simulation
A ready task whose run had started still says `todo` in its file, so the overlap check did not count it as in work. CA-03 (files overlapping CA-01) started next to CA-01's author run. Fixed: tasks with a running run count as in work. Unit test `counts a task with a running run as in work…` added.

### Tests
- `plan.test.ts` (9): order by step; file overlaps (including a running task); another family for reviews; none for an unknown author family; a review taken outside the pool; a pooled reviewer in round 2; repair to its author only; one run per agent and task, the parallel limit; each start once; an empty pool.
- `simulation.test.ts` (DoD), a live server with two fake agents (`claude-code` → claude, `codex` → gpt) that read the role prompt on stdin and edit the task file like an agent. The plan: CA-01 `src/a/**`; CA-02 after CA-01; CA-03 overlapping CA-01; CA-04 after CA-02 and CA-03. The reviewer sends CA-02 back once; the test merges `done` tasks as the owner. Checked:
  - off by default, nothing starts;
  - the setting needs the token (401);
  - **progress 100 %**;
  - exactly the 10 expected runs (4 authors, 5 reviews, 1 repair);
  - each reviewer of another family than its author;
  - the repair by CA-02's author;
  - never two runs on one agent and never more than 2 at once (from the agents' own start/end log);
  - CA-03 starts only after CA-01's author run ended, and CA-02 only after CA-01's review;
  - paused, a new ready task does not start, and resuming starts it.

  ~3.2 s; 5/5 green in a row.
- e2e `auto-dispatch.spec.ts` (example data): off by default, Turn on disabled until an agent is picked, on, the waiting reason, Pause, Polish.
- Two expectations updated for the new `runs.auto` default (`project-config.test.ts`, the CA-30 settings test).

### Sabotage proofs (each restored, `cmp` identical)
1. Reviewer of any family → `gives a review only to another family…` and the simulation fail.
2. A running task not counted as in work → `counts a task with a running run…` and the simulation fail.
3. A busy agent takes a ready task → 3 plan tests and the simulation fail.
4. Starts not remembered → `starts each (task, role, round) once` fails.
5. `if (!auto.enabled) return []` removed → the simulation fails (something started while off).
6. Repair to any free agent → `sends a repair back to its own author only` fails.

### Local checks
`pnpm check` in the worktree: exit 0. lint ✔, format ✔, typecheck ✔, vitest 42 files / 989 tests ✔, build ✔, Playwright 36/36 in 20.3 s.

### After review round 1 (author, at the owner's request)

Commits `bcefb1f` (merge of `main` with CA-40 and CA-32) and the next one, after Gemini's round 1 (`done`, on `4818842`):
- Merge conflicts in `packages/web/src/api/contract.ts` and `packages/web/src/app/styles.css` resolved by keeping both sides; only CA-31's additions differ from `main`.
- The reviewer's note applied: `autoDispatchPool` uses `headlessStatus` (CA-40). Unconfirmed agents (`antigravity`, `opencode`) are listed in `skippedAgents` with the docs reason instead of failing at `startRun` on every round.
- New `pool.test.ts`: claude-code → claude and codex → gpt kept; antigravity, opencode and an unknown id skipped with their reasons. Sabotage `if (!status.startable)` → `if (false)` → the test fails; restored, `cmp` identical.
- `pnpm check`: exit 0. vitest 44 files / 1024 tests, Playwright 39/39 in 23.3 s.

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (antigravity, gemini)

Verdict: **done**. Reviewed `git diff main...HEAD` (commit `4818842`, 21 files) against Scope, Definition of done, and `AGENTS.md`.

- `packages/server/src/dispatch/plan.ts` is pure and clean: enforces `maxParallel`, one run per agent/task, reviews first with strict cross-family check (refusing unknown author family and respecting reviews taken outside the pool), repairs to the original author only, ready tasks ordered by step then id with file-overlap exclusion (including tasks with a running run), and one-time `(task, role, round)` start keys. Never merges.
- `packages/server/src/dispatch/auto-dispatcher.ts` stays off by default (`runs.auto.enabled: false`, `agents: []`), serializes ticks under the ledger file lock, persists starts atomically, and stops before `runs.stopAll()` on server close.
- `packages/web/src/dispatch/AutoDispatchPanel.tsx` has accessible controls, PL/EN i18n, disables Turn on until at least one agent is selected, and surfaces waiting/error reasons cleanly.
- `packages/server/src/dispatch/simulation.test.ts` drives a 4-task plan with 2 fake agents to 100 % progress, verifying step order, file overlap, cross-family review, repair round, concurrency caps, and pause/resume.
- **Checks (in `C:\dev\CooperationAI-wt\CA-31`):** full `pnpm check` exit 0 (lint, format:check, typecheck, vitest 42/42 files / 989 tests, build, Playwright E2E 36/36 in 22.0 s).
- **Sabotage repeated:** removed the cross-family filter in `packages/server/src/dispatch/plan.ts:138-143` → `gives a review only to another family, and none when the author family is unknown` failed (`SABOTAGE_EXIT=1`); restored with `git checkout --`, `git status --short` clean.
- No blocking findings. Note for merge order: once CA-40 is merged, `autoDispatchPool` can optionally switch from `adapterSupportsHeadless` to `headlessStatus` so unconfirmed adapters show in `skippedAgents` rather than failing at `startRun`.
