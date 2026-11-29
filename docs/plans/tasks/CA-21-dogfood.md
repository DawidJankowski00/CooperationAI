---
id: CA-21
title: Dogfood: CooperationAI tracks its own plan
area: Release
kind: task
parent:
origin: owner
status: done
assignee:
author: antigravity-claude
author_family: claude
reviewer: antigravity
reviewer_family: gemini
depends_on: [CA-07, CA-11, CA-12]
blocked_by: []
files: [docs/plans/**, .coop/config.json, README.md]
estimate: 0.5d
branch: chore/dogfood-own-plan
worktree: C:\dev\CooperationAI-wt\CA-21
round: 0
merged: 7c7113a
issue:
blocked_reason:
---

# CA-21 — Dogfood: CooperationAI tracks its own plan

Plan: [00-main-plan.md](../00-main-plan.md) §14. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

This repository is connected to itself and its page shows this plan.

## Scope

- [x] Connect this repository with `tasksDir: docs/plans/tasks` (versioned here, unlike other projects)
- [x] Owner questions read from the main plan §16
- [x] README links to the page and the generated PROGRESS.md

## Definition of done (besides the common one)

- The page shows all CA tasks with correct steps and percentage

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

Commit `b32cfa2` on `chore/dogfood-own-plan`.

**Done**

- `.coop/config.json`: `prefix: CA`, `tasksDir: docs/plans/tasks`, `planFile: docs/plans/00-main-plan.md` (owner questions come from §16 through the existing `parseOwnerQuestions`), `areas` in the order used by the task files, `checks: ["pnpm check"]`, `port: 4747`, `language: en`.
- `README.md` → Status: no longer "nothing is implemented"; links to the config, the progress page (`node packages/cli/dist/bin.js serve`, port from the config) and `.coop/PROGRESS.md` / `.html` (`… progress`).
- `README.md` added to `files` (owner agreed in the chat), as the scope requires the README link.

**Decisions**

- The config is written by hand, not by `coop connect`: connect also writes the rules file, instruction stubs and skills, which already exist here and are outside this task's `files`.
- `.coop/PROGRESS.md` / `.html` are **not committed**: they are regenerated from the live board (uncommitted edits in the main checkout) and would be stale or conflict on every merge. The README link therefore points to a file that exists after `coop progress`. Adding `.coop/PROGRESS.*` to `.gitignore` was left out (not in `files`) — a one-line follow-up for the owner or a later task.
- No sabotage: no code fix or guard was added, only configuration and docs. No new automated test (it would live in `packages/core` or `packages/cli`, outside `files`); verification was done by hand, below.

**Verification**

- Worktree (`main` task files, 30 tasks): `node packages/cli/dist/bin.js progress` → `45 % merged (15.5 of 34.5 d)`; 15 merged, 4 ready, 11 waiting; steps 1–4 match `depends_on`; all six questions Q1–Q6 listed under "Your move"; `board --json` → `"problems": []`.
- Live board (copy of the main checkout's `docs/plans` into a temp folder with this config, then removed): 31 tasks, `44 % merged (15.5 of 35.5 d)`, `"problems": []`, CA-09 and CA-21 shown as being written by antigravity and antigravity-claude.
- `serve --port 47921` (started and stopped by PID): page served, 30 distinct task ids in the HTML.
- `pnpm check` green: lint, format, typecheck, vitest 26 files / 617 tests, build, e2e 19 passed.

**Not checked**

- `coop serve` on the default port 4747 and in a browser (only fetched by HTTP on a free port).
- The page header shows the folder name as the project name (`CA-21` in the worktree, `CooperationAI` in the main checkout); there is no `name` field in the config schema.

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (antigravity, gemini)

Reviewed `b32cfa2` (`git diff main...HEAD`, 2 files: `.coop/config.json`, `README.md`). Clean, minimal dogfooding setup matching every item of the scope and Definition of Done: `.coop/config.json` points `tasksDir` to `docs/plans/tasks` and `planFile` to `docs/plans/00-main-plan.md`, all 10 areas match the task files, and `README.md` links to the config, progress page, and generated `.coop/PROGRESS.md`. Not committing `.coop/PROGRESS.*` is the right call so merges never conflict. No findings.

Checks (in `C:\dev\CooperationAI-wt\CA-21`):
- `pnpm check` passed (lint ✔, format:check ✔, typecheck ✔, vitest 617/617 across 26 files ✔, build 6/6 ✔, Playwright e2e 19/19 ✔).
- `node packages/cli/dist/bin.js board --project C:\dev\CooperationAI-wt\CA-21 --json` → `tasks: 30, problems: 0`.
- `node packages/cli/dist/bin.js progress --project C:\dev\CooperationAI-wt\CA-21` → `45 % merged (15.5 of 34.5 d)`, `.coop/PROGRESS.md` contains Q1–Q6 from §16 of `00-main-plan.md`. Cleaned up generated `.coop/PROGRESS.*`; `git status --short` clean.
- No sabotage applicable (config and documentation only).
- Not checked: opening `http://127.0.0.1:4747` in a live browser, separate fresh `git clone`.

Verdict: **done**.
