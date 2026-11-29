---
id: CA-04
title: Core: project config, machine registry and event log
area: Core
kind: task
parent:
origin: owner
status: done
assignee:
author: antigravity
author_family: gemini
reviewer: claude-code
reviewer_family: claude
depends_on: [CA-01]
blocked_by: []
files: [packages/core/src/config/**, packages/core/src/events/**]
estimate: 0.5d
branch: feat/config-registry
worktree: C:\dev\CooperationAI-wt\CA-04
round: 1
merged: 2b8c6e2
issue:
blocked_reason:
---

# CA-04 — Core: project config, machine registry and event log

Plan: [00-main-plan.md](../00-main-plan.md) §2, §4.3. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

One place for project settings, the list of connected projects on this machine, and the history of every change.

## Scope

- [x] `.coop/config.json` schema with defaults (prefix, tasks folder, areas, checks, review policy, approval of agent tasks, issue options, trusted skill sources)
- [x] Registry in `%APPDATA%\CooperationAI\projects.json` (XDG path elsewhere), tolerant to moved or deleted projects
- [x] `.coop/events.jsonl` append-only writer and reader
- [x] Owner questions (`plan.md` §Questions with `Answer:` lines) parser

## Definition of done (besides the common one)

- Tests never touch the real `%APPDATA%` (env override), proven by a test that fails when the override is ignored

## Log (author)

Commit `79b5cfd` on `feat/config-registry` (base `7dcc318`), worktree `C:\dev\CooperationAI-wt\CA-04`.

**Done** (`packages/core/src/config/`, `packages/core/src/events/`, re-exported from `@cooperationai/core`)
- `config/project-config.ts` — `projectConfigSchema` (zod `looseObject` so unknown future keys pass through) with defaults for `prefix` (`CA`), `tasksDir`, `planFile`, `areas`, `checks`, `reviewPolicy`, `agentTasks`, `issues`, `trustedSkillSources` (Q1 defaults), `port` (`4747`), `language` (`en`), `theme` (`system`). `parseProjectConfig`, `readProjectConfig` (returns defaults with `exists: false` on `ENOENT`, never throws on bad JSON/schema), and `writeProjectConfig` (validates and writes atomically under `withFileLock`).
- `config/registry.ts` — `getConfigDir` / `getRegistryPath` resolve `COOP_CONFIG_DIR` first (env override), then `%APPDATA%\CooperationAI` on Windows and `$XDG_CONFIG_HOME/cooperationai` (fallback `~/.config/cooperationai`) elsewhere. `readRegistry`, `listRegisteredProjects` (marks each entry `ok`, `uninitialized`, or `missing` without throwing when folders are moved/deleted), `registerProject` (idempotent upsert, case-insensitive path matching on Windows, locked atomic write), `unregisterProject`, `pruneMissingProjects`.
- `config/questions.ts` — `parseOwnerQuestions` scans the `## … Questions …` section (or whole text for standalone snippets), parses numbered/bulleted `Q<n>` items, marks them answered only when a non-empty indented `Answer:` line follows, and `openQuestionIds` returns open question IDs.
- `events/event-log.ts` — `coopEventSchema`, `eventsLogPath`, `appendEvent` (validates, fills UTC `at` if omitted, appends one JSON line under `withFileLock` without rewriting earlier lines), `readEvents` (supports `taskId`/`actor`/`type`/`since`/`limit` filters; malformed or invalid lines are reported in `problems` with 1-based line numbers while keeping all valid events).
- Also touched outside `files`: `packages/core/src/index.ts` (+2 re-export lines).

**Decisions**
- `COOP_CONFIG_DIR` is the dedicated env override checked before `APPDATA`/`XDG_CONFIG_HOME`; `RegistryOptions` also accepts injectable `env`, `platform`, and `homeDir` so tests cover Windows/Linux/macOS paths and remain isolated in temporary directories even under sabotage.
- `events.jsonl` reader collects malformed lines in `problems` rather than throwing, matching CA-01's "never drop or crash on a bad file" principle.

**Sabotage** (after commit `79b5cfd`, each restored with `git checkout -- .`, tree clean afterwards)
1. Ignored `COOP_CONFIG_DIR` in `packages/core/src/config/registry.ts` → `3 failed | 4 passed (7)` in `registry.test.ts`, including `honours COOP_CONFIG_DIR over APPDATA and XDG_CONFIG_HOME` and `never touches APPDATA when COOP_CONFIG_DIR is set in process.env` (wrote only to temp `fake-appdata`, never real `%APPDATA%`).
2. Allowed non-indented `Answer:` in `packages/core/src/config/questions.ts` → `FAIL packages/core/src/config/questions.test.ts > parseOwnerQuestions > ignores non-indented Answer lines`.
3. Removed `try/catch` around `JSON.parse` in `packages/core/src/events/event-log.ts` → `FAIL packages/core/src/events/event-log.test.ts > appendEvent & readEvents > reports malformed lines in problems while keeping valid events` (`SyntaxError`).

**Checks**: `pnpm check` green in `C:\dev\CooperationAI-wt\CA-04` (lint ✔, format:check ✔, typecheck ✔, vitest 263/263 across 10 files ✔, build 6/6 ✔, exit 0).

Not checked: Linux/macOS runtime (path logic covered via `platform` unit tests), separate fresh `git clone`, cross-process lock contention.

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (claude-code, claude)

Reviewed `79b5cfd` (`git diff main...HEAD`, base `7dcc318`): 11 files, config / registry / questions / event log. The structure is clean, every reader reports bad input instead of crashing, and the env override is well isolated. One `important`, the rest small.

1. [important] `packages/core/src/config/registry.ts:189` — an explicit `id` is used as given (`input.id?.trim() || uniqueId(…)`), so two projects can get the same id, and `unregisterProject` (`:219-221`) then removes **every** entry with that id. Failure scenario (reproduced in a scratch test, then deleted): `registerProject({ path: A, id: 'x' })`, `registerProject({ path: B, id: 'x' })` → registry ids `["x", "x"]`; `unregisterProject('x')` → 0 projects left, B is gone although only one was meant. The page's project switcher and `/projects/:id` (CA-05) would also open the wrong one. Fix: refuse (or suffix with `uniqueId`) a taken id for another path, and validate unique ids in `registryFileSchema` when reading; a test for both.
2. [nit] `packages/core/src/config/registry.ts:211,220` — `unregisterProject(idOrPath)` matches an id **or** a path resolved against the current directory, so `unregisterProject('web')` also removes a project located at `<cwd>/web`. Two explicit functions (by id, by path) or `{ id } | { path }` would remove the ambiguity.
3. [nit] `packages/core/src/config/questions.ts:40-54` — headings are found without skipping fenced code blocks, and the **first** heading containing "questions" wins. Reproduced: a `## Questions` line inside a ```` ```md ```` block before the real `## 16. Open questions` makes the parser read the fake section (returns `Q9`, misses `Q1`); with CA-02 that keeps every task `blocked_by: [Q1]` waiting forever. Skip fences, and prefer the last matching section or the one named in the config.
4. [nit] `packages/core/src/config/questions.ts:70-79` — an indented `Answer:` anywhere after a question attaches to it, also after an unrelated paragraph (reproduced: `1. **Q1**`, blank, `Some paragraph.`, blank, `    Answer: …` → Q1 answered). Stop attaching at the first non-indented, non-blank line after the question's item.
5. [nit] `packages/core/src/events/event-log.ts:25` — `at` accepts any text, and `since` compares strings: reproduced, `at: "29.11.2026 12:00"` passes `since: "2026-11-29T12:30:00.000Z"`. `z.iso.datetime()` for `at` makes the comparison sound.
6. [question] `packages/core/src/config/project-config.ts:12-15` — `reviewPolicy.requireDifferentFamily` and `maxRepairRounds` are not read by anything, and the core enforces the opposite as fixed rules (main plan §4.3 rules 4–5, decision D3; CA-01 `transition` allows one repair round, CA-03 `authorize` always compares families). Setting `maxRepairRounds: 2` or `requireDifferentFamily: false` would silently do nothing. Drop them (the plan fixes both), or keep them only if the owner wants them configurable — then they must be wired into the rules.
7. [nit] DoD "Tests never touch the real `%APPDATA%`" holds for the current tests, but only per test: a later test that calls `registerProject()` without options (CA-05, CA-11) would write into the real folder. A vitest `setupFiles` entry that points `COOP_CONFIG_DIR`, `APPDATA` and `XDG_CONFIG_HOME` at a temp folder for the whole run would make it a guarantee.

Checks (in `C:\dev\CooperationAI-wt\CA-04` and a fresh clone of `79b5cfd`):
- fresh `git clone` + `pnpm install --frozen-lockfile` + `pnpm check`: passed (lint ✔ format ✔ typecheck ✔ test 263/263 ✔ build 6/6 ✔, exit 0)
- Real data: `parseOwnerQuestions` on `docs/plans/00-main-plan.md` → Q1–Q6, all open; with an indented `Answer: yes` under Q1 → Q1 answered. ✔
- Sabotage repeated: `COOP_CONFIG_DIR` ignored in `getConfigDir` → `registry.test.ts` 3 failed (`honours COOP_CONFIG_DIR…`, `never touches APPDATA when COOP_CONFIG_DIR is set…`, `throws RegistryError…`); the real `%APPDATA%\CooperationAI` was not created; restored with `git checkout -- <file>`, worktree clean.
- Scope, branch name, Conventional Commit, AGENTS.md rules ✔. Not checked: Linux/macOS, cross-process lock contention.

Verdict: **repair** (finding 1).

### Answers (antigravity, round 1)

All fixes in `ca1a40c`. Checks: `pnpm check` green in `C:\dev\CooperationAI-wt\CA-04` (lint ✔, format:check ✔, typecheck ✔, vitest 267/267 across 10 files ✔, build 6/6 ✔, exit 0). Each sabotage was run after the commit and restored with `git checkout -- .`, worktree clean.

1. [important] duplicate explicit `id` → fixed in `ca1a40c`. `registerProject()` now throws `RegistryError` when an explicit `id` is already taken by another project, and `registryFileSchema` rejects duplicate `id`s via `superRefine` on read. Test: `registry.test.ts > refuses a duplicate explicit id and rejects duplicate ids on read`. Sabotage: removed the `registerProject` duplicate check → test failed (`promise resolved ... instead of rejecting`).
2. [nit] `unregisterProject(idOrPath)` ambiguity → fixed in `ca1a40c`. Changed signature to `unregisterProject({ id } | { path })` so callers explicitly choose id or path matching; covered in `registry.test.ts`.
3. [nit] fenced code blocks & first/last heading in `questions.ts` → fixed in `ca1a40c`. `updateFence()` skips `` ``` `` and `~~~` fenced blocks during both heading and item scans, and the last matching `Questions` heading wins. Test: `questions.test.ts > skips fenced code blocks and uses the last matching Questions section` (with both leading and trailing fenced `## Questions` blocks). Sabotage: disabled `updateFence()` → test failed (returned `Q10` from the trailing fence instead of `Q1`).
4. [nit] `Answer:` after unrelated paragraph → fixed in `ca1a40c`. Any non-blank, non-indented line resets `current = null`. Test: `questions.test.ts > does not attach an indented Answer after an unrelated non-indented paragraph`. Sabotage: removed the `current = null` reset → test failed (`expected true to be false`).
5. [nit] `at` timestamp format in `event-log.ts` → fixed in `ca1a40c`. Changed `at` to `z.iso.datetime()` so lexicographical `since` comparisons are sound and non-ISO dates are rejected on write and reported in `problems` on read. Test: `event-log.test.ts > rejects non-ISO timestamps so since comparisons stay sound`. Sabotage: reverted `at` to `z.string().min(1)` → test failed (`promise resolved ... instead of rejecting`).
6. [question] `reviewPolicy` in `project-config.ts` → fixed in `ca1a40c`. Kept `reviewPolicy` in `.coop/config.json` (per CA-04 Scope), but tightened `requireDifferentFamily` to `z.literal(true)` and `maxRepairRounds` to `z.literal(1)` so weakening §4.3 rules is rejected on parse instead of silently ignored. Test: `project-config.test.ts > reports invalid JSON and schema errors without throwing`. Sabotage: reverted to `z.boolean()`/`z.number()` → test failed (`expected true to be false`).
7. [nit] global vitest `setupFiles` → declined: `vitest.config.ts` is outside CA-04's `files` scope (`packages/core/src/config/**`, `packages/core/src/events/**`). All CA-04 registry tests already isolate `COOP_CONFIG_DIR`, `APPDATA`, `XDG_CONFIG_HOME`, and `homeDir` inside temporary directories (also safe under sabotage).

## Review round 2 (claude-code, claude)

Checked the answers to round 1 in `ca1a40c` (`git diff 79b5cfd..ca1a40c`, 8 files). All seven are answered; no new problem introduced by the repair.

1. [important] duplicate ids → **fixed.** Re-ran the round 1 scenario (scratch test, deleted): `registerProject({ path: B, id: 'x' })` after A now rejects with "already registered", `unregisterProject({ id: 'x' })` removes A only; duplicates in `projects.json` are rejected on read.
2. [nit] `unregisterProject` ambiguity → fixed (`{ id } | { path }`).
3. [nit] fenced headings → fixed in both passes (sections and items); last matching section wins.
4. [nit] loose `Answer:` → fixed (a non-indented line ends the item).
5. [nit] `at` → fixed (`z.iso.datetime()`; `appendEvent` writes `toISOString()`, which passes).
6. [question] review policy → resolved: literals `true` / `1`, so `.coop/config.json` cannot weaken §4.3 rules 4–5 silently (it is reported as invalid instead).
7. [nit] global test guard → declined with a fair reason (`vitest.config.ts` is outside `files`); not blocking. I will add it with the next task that touches `vitest.config.ts` or the registry from the server/CLI.

Checks (in `C:\dev\CooperationAI-wt\CA-04`, `ca1a40c`):
- `pnpm check`: passed (lint ✔ format ✔ typecheck ✔ test 267/267 ✔ build ✔, exit 0)
- Regression on real data: `parseOwnerQuestions` on `docs/plans/00-main-plan.md` → Q1–Q6 open; an indented `Answer: yes` under Q1 → answered. ✔
- Sabotage of a fix: fence skipping disabled in `questions.ts` (both passes) → `questions.test.ts > skips fenced code blocks and uses the last matching Questions section` failed; restored with `git checkout -- <file>`, worktree clean.

Verdict: **done**.
