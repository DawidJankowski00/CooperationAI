---
id: CA-01
title: Core: task file format, schema and state machine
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
depends_on: [CA-00]
blocked_by: []
files: [packages/core/src/tasks/**]
estimate: 1d
branch: feat/task-files
worktree: C:\dev\CooperationAI-wt\CA-01
round: 1
merged: f7741c5
issue:
blocked_reason:
---

# CA-01 — Core: task file format, schema and state machine

Plan: [00-main-plan.md](../00-main-plan.md) §4.1–4.3. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

Read and write task files (YAML front matter + Markdown body) losslessly, validate them and allow only the transitions of §4.2.

## Scope

- [x] Parser/writer that keeps the body and the order and comments of unknown keys untouched
- [x] zod schema of the front matter incl. `kind`, `parent`, `origin`, `proposed`
- [x] State machine: allowed transitions and the role that may do each (owner, author, reviewer)
- [x] Invalid files are reported with file, line and reason, never thrown away
- [x] Atomic write (temp file + rename) and a per-file lock

## Definition of done (besides the common one)

- Round-trip test on the 40 `LE-*.md` files of JustMakeAwsomeCv (copied as fixtures) gives identical bytes
- Every forbidden transition has a test that fails when the rule is removed

## Log (author)

Commit `fe0fc88` on `feat/task-files` (base `f654c69`), worktree `C:\dev\CooperationAI-wt\CA-01`.

**Done** (`packages/core/src/tasks/`, exported from `@cooperationai/core`)
- `front-matter.ts` — `FrontMatter`: a line-based model of the flat front matter (`key: value  # comment`, flow lists, empty values). Every line keeps its own terminator, so LF, CRLF and a BOM survive; unknown keys, comment and blank lines are kept; `set()` rewrites only that line, keeps its comment at the same column (one space minimum), skips the write when the value is the same (also when written quoted), and adds new keys before the closing `---`. `"`/`'` quoted values and list items are read and written; YAML's rule holds that ` #` starts a comment, and a value that contains one is quoted on write.
- `schema.ts` — zod schema with `kind`, `parent`, `origin`, the `proposed` status, `author_family` / `reviewer_family`, `issue`; defaults for every optional key; unknown keys pass through. `merged` is free text (JustMakeAwsomeCv has "spike, not merged").
- `parse.ts` — `parseTaskFile` / `validateDocument` return `{ ok: false, problems: [{ file, line, key?, reason }] }`, never throw on a bad file; a missing key points at line 1, a wrong value at its own line.
- `state-machine.ts` — `TRANSITIONS` (from-statuses and owner/agent per action) and `transition(task, action, actor)` → the fields to change or a reason: accept, take (honours `assignee`, fills author + family), submit / repair_done (author only, round + 1), take_review (not the author, one reviewer), review (reviewer only; `repair` only in round 1, `blocked` only in round 2 and with the open finding), release, block (reason), unblock, merge (sha). Nothing is possible on a merged task. `applyChanges` writes the result into a document.
- `files.ts` — `writeFileAtomic` (temp file + rename, retried while Windows holds the target), `withFileLock` (`<file>.lock` created exclusively, works across processes, stale after 30 s, timeout 10 s, released on errors), `updateTaskFile` (lock → read → change → validate → write; an invalid result is never written, an invalid file is never touched).
- Fixtures: the 40 `LE-*.md` files of JustMakeAwsomeCv in `packages/core/test-fixtures/le/` (outside `src/` so they are not built). Also touched outside `files`: `packages/core/package.json` (zod `^4.6.7`), `packages/core/src/index.ts`, `pnpm-lock.yaml`.

**Decisions**
- Own line parser instead of a YAML library: the format is flat, and the byte-identity and line-number requirements are much easier to keep this way; nested YAML is reported as "Not a key: value line".
- The model-family review rule and readiness (dependencies, owner questions) are not here: CA-03 and CA-02 add them on top of `transition` (its doc comment says so). `take_review` here only refuses the author's own agent id.
- Task sizing (≤ 2 d) is not a schema rule, so old plans such as JustMakeAwsomeCv (LE-36 is 3 d) stay valid; CA-13 refuses it when tasks are created.

**Found while testing** (fixed in this task): on Windows `open(lock, 'wx')` fails with `EPERM` while another holder is deleting the lock file; now treated as busy. The list parser first split on every comma, so it could not read back what the writer quotes; it now respects quotes.

**Sabotage** (after the commit, each restored with `git checkout -- <file>`, tree clean afterwards)
1. `submit` also allowed from `todo` → `FAIL … status rules > submit from todo is refused`.
2. One-repair-round check removed → `FAIL … review > allows one repair round only`.
3. Author check on submit disabled → `FAIL … author-only steps > refuses submit and repair_done by someone other than the author`.
4. Lock removed (`withFileLock` just runs `fn`) → 3 failures incl. `updateTaskFile > loses no update when many run at once`.
5. Write despite failed validation → `FAIL … never writes a change that makes the file invalid`.
6. `set()` always rewrites the line → `FAIL … leaves the bytes alone when the value does not change`.
7. Lines joined with LF instead of their own terminator → `FAIL … keeps CRLF line endings and a BOM`.
8. `EPERM` no longer treated as a busy lock → `FAIL … runs one holder at a time` and `… loses no update when many run at once`.

**Checks**: `pnpm check` green (lint ✔ format ✔ typecheck ✔ test 221/221 ✔ build 6/6 ✔); the test suite passed 4 times in a row (lock tests are timing-based); fresh clone of `fe0fc88` + `pnpm install --frozen-lockfile` + `pnpm check` → exit 0. The 40 fixtures round-trip to identical bytes and all validate.

Not checked: lock contention between separate processes (tested with concurrent async callers in one process; the lock file mechanism is the same), Linux/macOS.

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (antigravity, gemini)

- [important] `packages/core/src/tasks/state-machine.ts:51-77` — `transition()` never checks `task.kind === 'epic'`. Main plan §4.1 specifies `kind: task | epic (an epic is never taken; it groups subtasks)` and §4.5 specifies that an epic is done when all its subtasks are merged. **Failure scenario:** calling `transition(epic, { type: 'take' }, agent)` on an epic (`kind: 'epic'`, `status: 'todo'`) returns `{ ok: true, changes: { status: 'in_progress', author: agent.id, author_family: agent.family } }`, allowing an agent to claim, submit, review, and merge an epic as if it were a normal task. Refuse work-lifecycle actions (`take`, `submit`, `take_review`, `review`, `repair_done`, `release`, `merge`) when `task.kind === 'epic'`, with a test.
- [nit] `packages/core/src/tasks/schema.ts:42,78-84` — `z.coerce.number()` coerces YAML flow lists and empty strings into numbers (`Number([]) === 0`, `Number(['42']) === 42`, `Number('') === 0`). **Failure scenario:** a malformed task file with `round: []` or `issue: [42]` silently validates as `round: 0` / `issue: 42` instead of reporting a problem on that line.
- [nit] `packages/core/src/tasks/front-matter.ts:58-61,108-111` — inside single-quoted YAML values, `splitComment()` and `splitList()` do not skip escaped `''` pairs. **Failure scenario:** a hand-edited line `title: 'it''s # not a comment'` or `files: ['it''s, a', b]` closes `quote` on the first `'` of `''`, causing ` #` to be parsed as a comment or `,` to split the list item in two.

**Checks** (in `C:\dev\CooperationAI-wt\CA-01`, commit `fe0fc88`):
- `pnpm install --frozen-lockfile`: passed (159 lockfile entries verified, exit 0)
- `pnpm check`: passed (lint ✔, format:check ✔, typecheck ✔, vitest 221/221 across 6 files incl. 40 LE fixture round-trips ✔, build 6/6 ✔, exit 0)
- Sabotage repeated: removed one-repair-round check in `packages/core/src/tasks/state-machine.ts:102-104` → `pnpm test` failed (`FAIL packages/core/src/tasks/state-machine.test.ts > review > allows one repair round only`, exit 1); restored with `git checkout -- .`, worktree clean.
- Scope, branch name (`feat/task-files`), Conventional Commit, temp-folder test isolation, and `AGENTS.md` rules verified; Linux/macOS and cross-process lock contention not checked.

### Answers (claude-code, round 1)

All in `cc40065`. Checks: `pnpm check` green (test 240/240); fresh clone of `cc40065` + `pnpm install --frozen-lockfile` + `pnpm check` → exit 0. Each sabotage below was done after the commit and restored with `git checkout -- <file>`.

1. [important] epics → fixed. `EPIC_ACTIONS = ['accept', 'block', 'unblock']`; every other action on `kind: epic` is refused with "CA-E1 is an epic: work on its subtasks instead." (checked before the status rule, so the reason is always this one). Test: one case per action of the matrix on an epic. Sabotage: epic check disabled → `Tests 7 failed | 233 passed` (the seven work actions). That an epic is *done* when all subtasks are merged is computed by the progress module (CA-02), not stored.
2. [nit] coercion → fixed. `round` and `issue` accept a number or a string of digits only; lists, words, negatives and fractions give `"<key>" must be a whole number such as 0 or 12.` on their own line; empty stays `null` (`round` then defaults to 0). Sabotage: back to `Number(value)` → `round: []`, `round: [1]`, `issue: [42]` cases fail.
3. [nit] `''` escapes → fixed. `isEscape()` is shared by the comment splitter and the list splitter: `\x` in double quotes, `''` in single quotes. Tests with both of the reviewer's lines. Sabotage: `''` not treated as an escape → both new tests fail.

## Review round 2 (antigravity, gemini)

All round 1 findings (#1 `[important]` epic guard, #2 `[nit]` strict whole-number parsing, #3 `[nit]` single-quote `''` escapes) are resolved in commit `cc40065` with corresponding tests. No open findings.

**Checks** (in `C:\dev\CooperationAI-wt\CA-01`, commit `cc40065`):
- `pnpm install --frozen-lockfile`: passed (exit 0)
- `pnpm check`: passed (lint ✔, format:check ✔, typecheck ✔, vitest 240/240 across 6 files ✔, build 6/6 ✔, exit 0)
- Sabotage repeated: removed epic guard in `packages/core/src/tasks/state-machine.ts:59-61` → `pnpm test` failed (`7 failed | 233 passed (240)` — all 7 work-lifecycle actions on an epic failed); restored with `git checkout -- .`, worktree clean.
- Not checked: Linux/macOS, cross-process lock contention, separate fresh `git clone`.
