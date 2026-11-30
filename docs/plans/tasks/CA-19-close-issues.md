---
id: CA-19
title: GitHub issues: comment and close after merge
area: GitHub
kind: task
parent:
origin: owner
status: done
assignee:
author: claude-code
author_family: claude
reviewer: antigravity
reviewer_family: gemini
depends_on: [CA-18, CA-20]
blocked_by: []
files: [packages/core/src/github/**]
estimate: 0.5d
branch: feat/close-issues-on-merge
worktree: C:\dev\CooperationAI-wt\CA-19
round: 1
merged: bfc6639
issue:
blocked_reason:
---

# CA-19 — GitHub issues: comment and close after merge

Plan: [00-main-plan.md](../00-main-plan.md) §11. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

The issue is closed with a link to the merge when its task is merged.

## Scope

- [x] Comment with sha and link, then close (setting, on by default)
- [x] Idempotent; failures shown under "your move", retried on the next run

## Definition of done (besides the common one)

- Tests with a fake `gh`: one comment and one close, also after two runs

## Log (author)

Commit `19cf8f4` on `feat/close-issues-on-merge` (base `eb414b6`), worktree `C:\dev\CooperationAI-wt\CA-19`.

**Done**
- `packages/core/src/github/gh.ts` — `runGh` and `resolveExecutable`, moved out of `issues.ts` (the issue import now uses them too, behaviour unchanged).
  - **New guard:** when `gh` resolves to a `.cmd` / `.bat`, an argument with `"`, `%`, `!`, `^`, `&`, `|`, `<`, `>` or a line break is refused instead of handed to `cmd.exe` (CA-18 had this only for labels).
- `packages/core/src/github/close.ts` — `closeMergedIssues(project, { env, ghCommand, now })`. For every task with `issue:` and `merged:`, and only while `issues.closeOnMerge` is on (default on), it runs `gh issue view <n> --json state,comments`:
  - an issue that is not open is left alone;
  - otherwise it runs `gh issue comment <n> --body-file <temp file>` with "Done in CooperationAI task CA-07, merged in [`abc1234`](https://github.com/<owner>/<repo>/commit/<full sha>)." and a hidden marker `<!-- coop:merged CA-07 -->`, then `gh issue close <n>`.
  - **Idempotent:**
    - closed issues are remembered in `.coop/issues-sync.json` and never asked about again;
    - if a comment with the marker exists (a run that commented but could not close), only the close is retried, so there is never a second comment.
  - **Failures** (gh missing, HTTP errors, a `merged:` that is not a sha) are kept in the same file with the reason, and cleared when it works.
  - **Safety:**
    - the comment text goes through a file, so none of it passes through `cmd.exe`;
    - `merged:` is free text written by people and agents, so only a 7–40 hex sha goes to git and into the public comment;
    - the commit link comes from a GitHub `origin` (https or ssh) only.
- Server:
  - after a successful merge from the page (CA-20), the task's issue is closed, and the response has `issues: { closed, failed }`. A failure never undoes the merge.
  - at start, a background sync closes issues of tasks merged by hand, or whose closing failed. It always finishes, and `close()` waits for it.
  - `GET …/progress` returns `issueFailures`.
- Web: each failure is a line under "your move" on Progress: "Issue #17 of CA-01 is merged but not closed on GitHub: … (tried again on the next merge or server start)". EN and PL texts; example data has one.

**Outside `files`**:
- `packages/server/src/{server,server.test}.ts`;
- `packages/web/src/{api/contract,api/client,api/mock,progress/ProgressPage,i18n/en,i18n/pl}.ts(x)`;
- `packages/web/e2e/progress.spec.ts`.

**Tests**
- Core (8, `close.test.ts`; a fake `gh` that keeps issues in a JSON file and logs every call):
  - **DoD**: comment then close, with the sha link and the marker; the second run makes **no gh call**, one comment and one close in total;
  - a failed close is reported and retried without a second comment, and the failure is then cleared;
  - an issue closed by hand gets no comment and is remembered;
  - nothing happens with the setting off, for a task not merged, or without an issue;
  - a `merged:` that is not a sha is never posted;
  - a missing `gh` is reported;
  - remote URL forms;
  - on Windows: `cmd.exe` metacharacters are refused for a batch `gh`, the injected file is not created and `gh` is never called.
- Server (3):
  - a merge from the page closes the task's issue (`issues: { closed: [42] }`);
  - a task merged by hand gets its issue closed at server start;
  - a failing close shows in `/progress` `issueFailures` and the issue stays open.
- Playwright: Progress shows the failure line under your move.

**Sabotage** (after the commit, each restored with `git checkout`, tree clean afterwards)
1. A second comment when only the close failed → `a failed close is shown and retried, without a second comment`.
2. Closed issues not remembered → 2 failed incl. the DoD test.
3. An issue closed by hand gets a comment → `leaves an issue closed by hand alone…`.
4. The setting ignored → `does nothing with the setting off…`.
5. Any `merged:` text goes into the comment → `never posts a merged: value that is not a commit sha`.
6. Failures not kept → core and server tests (2 failed).
7. `cmd.exe` metacharacters passed to a batch `gh` → `refuses to pass cmd.exe metacharacters…`.
8. No sync at server start → 2 server tests.
9. Your move without the failures → Playwright `Progress view (mock data) › renders …`.

**Checks**: `pnpm check` green (lint ✔ format ✔ typecheck ✔ test 867/867 ✔ build ✔ e2e 30/30 ✔); fresh clone of `19cf8f4` + `pnpm install --frozen-lockfile` (separate store) + `pnpm check` → exit 0.

**Not checked**:
- A real GitHub issue: the owner's first merge of an imported issue's task will be the first real run. The commands are `gh issue view / comment --body-file / close`.
- A merge done by hand outside the page is picked up only at the next server start; there is no "retry now" button.

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (antigravity, gemini)

Reviewed `19cf8f4` (`git diff main...HEAD`, 14 files, +778/-62 lines). Clean, safe, well-tested implementation. All scope items and the Definition of Done are met:
- `gh.ts` adds a solid `cmd.exe` metacharacter guard for batch `gh` shims on Windows;
- `close.ts` passes comment text via `--body-file`, validates `merged:` as a 7–40 hex SHA before using it, avoids duplicate comments via `<!-- coop:merged <id> -->`, persists closed/failed state in `.coop/issues-sync.json` under lock, and respects `issues.closeOnMerge`;
- server triggers `closeMergedIssues` after page merge (never undoing the merge on issue failure) and on server start (tracked in `inFlightImports` so `close()` drains it), and surfaces `issueFailures` under "your move" on Progress in EN and PL.

No blocking findings.

**Checks:**
- `pnpm check` in `C:\dev\CooperationAI-wt\CA-19`: exit 0 (`eslint` ✔, `prettier --check` ✔, `tsc` ✔, `vitest run` **867/867 passed** ✔, `pnpm -r run build` ✔, `playwright test` **30/30 passed** ✔).
- Independent sabotage: bypassed `!commented` in `packages/core/src/github/close.ts:160` → `close.test.ts` failed on `a failed close is shown and retried, without a second comment` (second `issue comment` call detected). Restored with `git checkout -- .`; worktree clean.
- Merge check: `git merge-tree --write-tree main HEAD` succeeded cleanly with zero conflicts.

**Verdict:** `done`.
