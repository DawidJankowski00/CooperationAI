---
id: CA-46
title: Work modes: Safe, No tests, Turbo auto, Turbo, Turbo plus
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
depends_on: [CA-45]
blocked_by: []
files: [packages/core/src/**, packages/server/src/**, packages/mcp/src/**, packages/cli/src/**, packages/web/**, docs/**]
estimate: 1.5d
branch: feat/work-modes
worktree: C:\dev\CooperationAI-wt\CA-46
round: 1
merged: d58c862
issue:
blocked_reason:
---

# CA-46 — Work modes: Safe, No tests, Turbo auto, Turbo, Turbo plus

Plan: [00-main-plan.md](../00-main-plan.md) §4.3, §9.3. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

The owner picks per project how strict the work is, on a new Settings page. `safe` (default) is exactly what there was.

| Mode | Tests | Review by another family | Merge |
|---|---|---|---|
| `safe` | yes | yes | owner |
| `no_tests` | not run | yes, by reading | owner |
| `turbo_auto` | the agent decides | no | owner |
| `turbo` | not run | no | owner |
| `turbo_plus` | not run | no | automatic, when a task is handed in |

## Scope

- [x] Core: `workMode` in `.coop/config.json`, one table of what each mode means; without review "submit" ends in `done`, and the task file keeps the mode (`work_mode`)
- [x] Merging runs the project's checks only in modes with tests
- [x] Turbo plus: handing in merges the branch (never pushes); refused with uncommitted work; a conflict or an unclean main checkout merges nothing and leaves the task to the owner; one merge at a time per project
- [x] Agents learn the mode: rules file, `coop_hello`, `coop_take_task`, `coop_submit_for_review`, `coop_take_review`, prompts in PL and EN
- [x] CLI: `coop mode [<mode>]`
- [x] Web: Settings page with the mode and what it switches off; the task page shows that a task had no review or no tests

## Definition of done (besides the common one)

- `safe` behaves as before in core, MCP, CLI and server
- Turbo plus proven with a real git repository, including the conflict, unclean and uncommitted cases

## Log (author)

Branch `feat/work-modes`, worktree `C:\dev\CooperationAI-wt\CA-46`, base `ba08cc8`. Requested by the owner, who also asked for Turbo plus (merge by itself).

### Decisions

- **One table** (`packages/core/src/config/work-mode.ts`): tests / review / autoMerge per mode. Other code asks the table, never compares mode names.
- **No review**: `submit` and `repair_done` end in `done`; the front matter keeps `work_mode`, so the task page shows "not reviewed · tests not run". Rule 4 (another family) still holds for every review that takes place. A task already in `review` when the mode changes still gets its review.
- **Checks at merge** run in `safe` and `turbo_auto`, not in the three modes without tests.
- **Turbo plus** (`packages/core/src/merge/auto-merge.ts`): runs right after a hand-in (MCP, CLI, server), through the same `mergeTask`, and never pushes. Only tasks handed in under this mode; earlier `done` tasks wait for the owner. Hand-in with uncommitted work is refused, because a merge would leave it out. A conflict, an unclean main checkout or a missing branch merges nothing; the task stays `done` and its history says why. The next hand-in tries it again.
- **One merge at a time** (`mergeTask`): lock `.coop/merge.lock`, kept fresh while checks run. Before, two merges could meet in one checkout.
- **MCP** read the project settings once per session; now it reads them on every call, so a change reaches connected agents.
- **Rules version 3**: a "Work mode" section says the mode wins over the rules about tests, sabotage and reviews. Connected projects need `coop connect` once; `coop_hello` already says so.

### Tests

- `work-mode.test.ts`, `auto-merge.test.ts` (12, real git): hand-in per mode, merge, uncommitted work, conflict, owner's own changes, earlier work, leaving the mode, dependencies, checks per mode, two merges at once.
- MCP (mode changed during a session, reviewer text, not merged), CLI (`coop mode`; take → worktree → submit → merged), server (401, 400, about, hand-in), e2e `settings.spec.ts`.

### Sabotage (each restored)

Review off in safe; checks run without tests; no merge lock; hand-in with uncommitted work; auto-merge with uncommitted work; earlier work merged; auto-merge after leaving the mode; dependency ignored; MCP keeping the first settings → 9/9 caught. Two of them were not caught at first and the tests were improved: leaving the mode had no test, and the dependency test passed because of the task order.

### Not checked

A real agent working in each mode: whether a model obeys "do not run tests" depends on the model, CooperationAI only tells it.

### Local checks

lint, format, typecheck, build ✔; vitest 49 files / 1150 tests ✔; Playwright 45/45 ✔. `plans.spec.ts:25` fails when run alone (6/6), also on `main` without this change → CA-50.

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (antigravity, gemini)

Verdict: **done**. Reviewed `git diff main...HEAD` (commits `ca73171`..`0d4b895`, 42 files) against Scope, Definition of done, and `AGENTS.md`.

- Single source of truth in `packages/core/src/config/work-mode.ts` (`WORK_MODES`, `workModePolicy`, `workModeNote` in EN/PL, browser-safe): `safe` preserves all previous behaviour; non-review modes transition `submit`/`repair_done` directly to `done` and record `work_mode` on the task file.
- `packages/core/src/merge/merge.ts` adds `.coop/merge.lock` with a 5 s heartbeat `utimes` to serialize merges across processes and skips project `checks` only when `workModePolicy(mode).tests === 'never'`.
- `packages/core/src/merge/auto-merge.ts` (`turbo_plus`) refuses hand-in when the worktree has uncommitted work (`handInProblem`), merges only tasks handed in under an `autoMerge` mode in dependency order, never pushes, and leaves conflicts or dirty main checkouts as `done` with an event log note for the owner.
- MCP re-reads project settings on each call so mode changes propagate immediately to connected agents; `coop mode [<mode>]` and `SettingsPage.tsx` (accessible `radiogroup`, confirmation dialog for `turbo_plus`, EN/PL i18n) cover CLI and web.
- **Checks (in `C:\dev\CooperationAI-wt\CA-46`):** `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `vitest run --maxWorkers=4` (49/49 files, 1150/1150 tests), `pnpm build` + `bundle:web` all green; Playwright E2E 44/45 on first pass + 1/1 green (3.7 s) on re-run of `issues.spec.ts:50`.
- **Sabotage repeated:** bypassed `handInProblem` in `packages/core/src/merge/auto-merge.ts:51` → `auto-merge.test.ts > refuses a hand-in with uncommitted work: nothing changes` failed (`SABOTAGE_EXIT=1`); restored via `git checkout --`, `git status --short` clean.
- No blocking findings.
