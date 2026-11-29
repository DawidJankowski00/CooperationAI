---
id: CA-03
title: Core: agents, model families, claims and the review rule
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
files: [packages/core/src/agents/**]
estimate: 1d
branch: feat/agents-review-rule
worktree: C:\dev\CooperationAI-wt\CA-03
round: 0
merged: 8d5f1f5
issue:
blocked_reason:
---

# CA-03 — Core: agents, model families, claims and the review rule

Plan: [00-main-plan.md](../00-main-plan.md) §4.3. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

Know who an agent is, what it holds, and refuse a review by the author's own model family.

## Scope

- [x] Agent identity: id, tool, family, model, session; declared at hello
- [x] Claims with leases, renewal, *stale* after 30 min, release by the owner
- [x] One task per agent at a time; `assignee` reservation honoured
- [x] Review rule: reviewer family ≠ author family, also across tools (Claude in Antigravity vs Claude Code)
- [x] "Who is doing what" summary for the page

## Definition of done (besides the common one)

- Tests: Claude Code author + Antigravity running Claude is refused; Antigravity running Gemini is accepted
- Sabotage: removing the family check makes the test fail

## Log (author)

Commit `800b22f` on `feat/agents-review-rule` (base `7dcc318`), worktree `C:\dev\CooperationAI-wt\CA-03`.

**Done** (`packages/core/src/agents/`, exported from `@cooperationai/core`)
- `identity.ts` — `KNOWN_TOOLS` (claude-code, claude-desktop → claude; gemini-cli → gemini; codex → gpt; antigravity, opencode → several families). `declareAgent(hello)` validates `{ id?, tool, family?, model?, session }`: the family is filled from a tool with a fixed one, a fixed-family tool cannot claim another (Claude Code is always `claude`), a multi-family tool must say which family it runs, a second session of a tool uses `<tool>-<n>` as id. `toolOf()`, `defaultFamily()`.
- `claims.ts` — `claimsOf(tasks)`: claims are **read from the task files** (author of `in_progress` / `repair`, reviewer of `review`), never stored a second time. `Presence`: last sign of life per agent (hello + `touch` on every call = the lease), `liveness()` → `active` / `stale` after 30 min / `unknown` for an agent that never said hello (it may work through files only). Serialisable to JSON for the server. Releasing a stale claim is the owner's `release` action of CA-01.
- `rules.ts` — `authorize(task, action, actor, allTasks)` = `transition()` of CA-01 + one task per agent (`take` / `take_review` refused while the agent holds another claim; `done` and merged work do not count) + the review rule: the reviewer's **family** must differ from the author's, checked at `take_review` and again at the verdict (a hand-edited `reviewer_family` is caught). `authorFamily()` falls back to the fixed family of the author's tool for files without `author_family` (JustMakeAwsomeCv style); unknown → the review is refused until the owner sets it. The owner is not bound by the agent rules.
- `summary.ts` — `whoIsDoingWhat(tasks, presence, now)`: one card per agent (tool label, family, model, liveness, last seen, the task it writes / fixes / reviews), busy agents first, free ones after.

**Decisions**
- Readiness and file overlaps are not checked here: they need the task graph of CA-02, which is not merged and is not a dependency of CA-03. The server (CA-05, depends on both) combines `authorize()` with `graph.isReady()` and `taskOverlap()`.
- When a claim started is not known yet (no event log until CA-04): the cards show liveness and last seen, not "for 40 min"; CA-05/CA-07 add the time from the events.
- `packages/core/src/index.ts` now also exports `./agents/index.js` (outside `files`; CA-02 and CA-04 touch the same line — trivial merge).

**Sabotage** (after the commit, each restored with `git checkout -- <file>`, tree clean afterwards)
1. Family check removed → `refuses Antigravity running Claude as reviewer of Claude Code`, `refuses another Claude Code session too`, `checks the family again at the verdict…` (4 failed) — the DoD sabotage.
2. Compared by agent id (tool) instead of family → the same 4 tests fail.
3. Verdict not re-checked → `checks the family again at the verdict, in case the file was edited by hand`.
4. One-task rule removed → `refuses a second task to an agent that is writing one`, `refuses a review to an agent that is reviewing another task`.
5. No fallback family for old files → `uses the fixed family of the author tool when author_family is missing`.
6. Fixed-family tool may claim another family → `declareAgent > refuses a family the tool cannot run`.
7. Lease never expires → 3 failed incl. `who is doing what > marks a holder without a recent sign of life as stale`.
8. `done` counted as held → `does not count accepted (done) or merged work as held`, `reads claims from the task files`.

**Checks**: `pnpm check` green (lint ✔ format ✔ typecheck ✔ test 265/265 ✔ build 6/6 ✔); fresh clone of `800b22f` + `pnpm install --frozen-lockfile` + `pnpm check` → exit 0.

Not checked: Linux/macOS; where the presence file lives and who writes it (server, CA-05).

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (antigravity, gemini)

No open findings. Identity declaration (`declareAgent`), file-derived claims and 30-minute lease tracking (`claimsOf`, `Presence`), cross-family review authorization (`authorize`, including verdict re-check and fallback for legacy files), and `whoIsDoingWhat` all match §4.3, the task scope, and the Definition of done cleanly.

**Checks** (in `C:\dev\CooperationAI-wt\CA-03`, commit `800b22f`):
- `pnpm install --frozen-lockfile`: passed (exit 0)
- `pnpm check`: passed (lint ✔, format:check ✔, typecheck ✔, vitest 265/265 across 7 files ✔, build 6/6 ✔, exit 0)
- Sabotage repeated: removed family check in `packages/core/src/agents/rules.ts:53-57` → `vitest` failed (`4 failed | 21 passed (25)` in `agents.test.ts`, including `refuses Antigravity running Claude as reviewer of Claude Code` and `checks the family again at the verdict, in case the file was edited by hand`); restored with `git checkout -- .`, worktree clean.
- Scope, branch name (`feat/agents-review-rule`), Conventional Commit, and `AGENTS.md` rules verified; Linux/macOS not checked.
