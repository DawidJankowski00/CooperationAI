---
id: CA-10
title: CLI: coop serve, board, progress and the agent workflow
area: CLI and connect
kind: task
parent:
origin: owner
status: done
assignee:
author: claude-code
author_family: claude
reviewer: antigravity
reviewer_family: gemini
depends_on: [CA-02, CA-03, CA-04]
blocked_by: []
files: [packages/cli/src/**]
estimate: 1d
branch: feat/cli
worktree: C:\dev\CooperationAI-wt\CA-10
round: 0
merged: 1a364a4
issue:
blocked_reason:
---

# CA-10 — CLI: coop serve, board, progress and the agent workflow

Plan: [00-main-plan.md](../00-main-plan.md) §6. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

The `coop` command for the owner and for agents without MCP.

## Scope

- [x] `coop serve [--open]`, `coop board [--mine]`, `coop progress` (writes PROGRESS.md and the self-refreshing PROGRESS.html)
- [x] `coop take / submit / review / repair / ask`, `coop task new`
- [x] `--json` output for scripts, clear errors and exit codes
- [x] Works in Windows PowerShell, cmd and bash

## Definition of done (besides the common one)

- End-to-end test: take → submit → review → done on a temp git repository
- PROGRESS.html of a fixture matches a snapshot

## Log (author)

Commits `96a6381` (feature) and `b4fa568` (refactor) on `feat/cli` (base `4fe2b35`), worktree `C:\dev\CooperationAI-wt\CA-10`.

**Done** (`packages/cli/src/`, the `coop` bin → `dist/bin.js`)
- `project.ts` — finds the project: nearest parent with `.coop/`, else (inside a task worktree, where `.coop/` does not exist) the main checkout through `git rev-parse --git-common-dir`; `--project <folder>` overrides. Reads `.coop/config.json` (CA-04), every task file named like a task (`CA-07-….md`, `CA-E1-….md`; README / `_template.md` are skipped), the owner questions of the plan file; builds the `TaskGraph` (CA-02) with the answered questions. Bad files are reported, not dropped.
- `board.ts` — `coop board` (plain table, `READY` for what can be taken, the graph's problems listed under it) and `--mine <agent>`: reviews it holds or may take (another family's work), its repairs, its work in progress; else the ready tasks not reserved for someone else.
- `progress.ts` — `coop progress` writes `.coop/PROGRESS.md` and `.coop/PROGRESS.html` (modelled on the JustMakeAwsomeCv page, light and dark, `<meta refresh 60>`, no scripts, titles escaped): at a glance (merged % as the bar, accepted % beside it, counts), your move (open questions, tasks to merge, blocked, proposals, file and graph problems), who is doing what (agents from the task files; free ones too), the queue by steps with each task's note and checklist count, areas, epics, merged, and the hand-written Notes kept between runs.
- `workflow.ts` — `take`, `submit`, `review` (no verdict = take the review; `--verdict done|repair|blocked [--reason]`), `repair`, and the owner's `accept`, `release`, `block --reason`, `unblock --to`. `take` checks readiness and file overlaps with tasks in progress (CA-02); every action is checked by `authorize` (CA-01 + CA-03) **on the file as it is under its lock** and written there; then an event goes to `.coop/events.jsonl` and the progress files are rewritten. The agent is `--as` / `--family` or `COOP_AGENT` / `COOP_FAMILY`, through `declareAgent`.
- `authoring.ts` — `coop task new` (next free number under a lock, epics `CA-E<n>`, slug from the title incl. Polish letters, template layout; refuses estimates above 2 d; an agent must give 3–7 sub-points, files and an estimate; `origin: agent:<id>` and `proposed` when `agentTasks.requireApproval`), `coop ask "…"` (next `Q<n>` appended to the last questions section of the plan file, created when missing).
- `serve.ts` — `coop serve [--open] [--port]`: until the full server (CA-05), a read-only progress page rebuilt on every request, bound to 127.0.0.1, other `Host` headers refused (403), other paths 404.
- `run.ts` / `io.ts` / `bin.ts` — `parseArgs` (strict), `coop help`, `--json` on every command (errors too: `{"error", "code"}`), exit codes 0 done · 1 refused by the rules · 2 wrong command line · 3 no project / task / file. Commands run in-process with an `Io` (cwd, env, stdout, stderr, clock) so tests need no build.

**Tests** — 24 CLI tests on real temporary git repositories: the DoD flow take → submit → review → done (with a refusal at every step: not the author, multi-family tool without `--family`, Claude in Antigravity reviewing Claude), the repair round and round-2 limit, running from a task worktree, not-ready / overlap / busy-agent / unknown task / unknown command / unknown option / missing agent / outside a project, files untouched after refusals, owner actions, `--json`, board and `--mine`, task new, ask, serve (200 / 403 / 404), notes kept, titles escaped. Snapshot (DoD): `src/__snapshots__/PROGRESS.html` and `PROGRESS.md` of a fixture with every state — checked by eye in Edge in both colour schemes before accepting it (fixed two things on the way: squashed area bars, and the "can start now" label on step 1).

**Outside `files`**: `packages/cli/package.json` (`bin`), `.prettierignore` (`**/__snapshots__/` — snapshots must stay byte for byte as the CLI writes them).

**Decisions**
- `coop serve` is a minimal page server now; CA-05 replaces it with the full server and the web app.
- The sizing rules for new tasks live in the CLI for now (`MAX_TASK_DAYS`); CA-13 needs the same rules — move them to the core then.
- The CLI has no presence data: agents from the task files are listed (free or busy), liveness comes with the server.

**Sabotage** (after the commit, each restored with `git checkout -- <file>`, tree clean afterwards)
1. The rule check removed — at first **not caught**: the rules were checked twice (before and under the lock), so the first check was dead code. Fixed in `b4fa568` (one check, under the lock); sabotaging that check → 4 failed incl. `runs the whole workflow with the rules of every step` and `a second task for a busy agent`.
2. Readiness not checked → `a task that is not ready` (3 failed).
3. File overlaps not checked → `files that overlap a task in progress`.
4. No worktree discovery → `works from inside a task worktree, where .coop does not exist`.
5. No event logged → `runs the whole workflow…`.
6. `<` not escaped in the page → the snapshot test and `escapes task titles in the page`.
7. Notes not kept → `keeps the hand-written notes between runs`.
8. Tasks above 2 days accepted → `refuses a task above 2 days…`.
9. Any `Host` accepted by serve → `shows the progress page on 127.0.0.1 and refuses other hosts`.
10. Refusal exit code 0 → 8 failed.

**Shells** (built `dist/bin.js` on a throwaway project): bash — `board`, `take` (0), a second `take` refused (1); Windows PowerShell — `submit` (0), `ask "Który port? (ąęł)" --json` (0, Polish letters kept in the plan file); cmd — `board --mine antigravity --family gemini` (0), unknown command → 2, unknown task → 3.

**Checks**: `pnpm check` green (lint ✔ format ✔ typecheck ✔ test 371/371 ✔ build ✔ e2e 10/10 ✔); fresh clone of `b4fa568` + `pnpm install --frozen-lockfile` + `pnpm check` → exit 0.

Not checked: `coop serve --open` opening the browser by hand (the start command is per OS); Linux/macOS; two separate `coop` processes on one task file at the same moment (the lock is the CA-01 one, tested in-process).

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (antigravity, gemini)

No blocking findings. All commands (`board`, `progress`, `serve`, `take`, `submit`, `review`, `repair`, `ask`, `task new`, plus owner `accept`/`release`/`block`/`unblock`), worktree root discovery, `--json` output and exit codes, single locked authorization check, event logging, HTML escaping, and snapshots are clean and thoroughly tested. Three non-blocking nits (good to fold in when task creation moves to core in CA-13):

- [nit] `packages/cli/src/authoring.ts:100-116` — front matter fields (`title`, `area`, `files`) are interpolated raw instead of using `formatValue()` from `@cooperationai/core`. **Failure scenario:** `--title "Fix #42 bug"` silently loses `#42 bug` as a YAML comment, and `--title "[UI] Dark mode"` fails `parseTaskFile` because `[UI]` parses as a list.
- [nit] `packages/cli/src/authoring.ts:81-85` — `--parent` checks that the referenced task exists, but not that `kind === 'epic'`. **Failure scenario:** `--parent CA-01` succeeds and immediately introduces a `parent_not_epic` graph problem.
- [nit] `packages/cli/src/authoring.ts:174` — `askOwner` finds the last `## … questions …` heading without skipping fenced code blocks (unlike `parseOwnerQuestions` in CA-04). **Failure scenario:** a trailing fenced `## Questions` example in `plan.md` gets the new `Q<n>` inserted inside the code fence.

**Checks** (in `C:\dev\CooperationAI-wt\CA-10`, commit `b4fa568`):
- `pnpm install --frozen-lockfile`: passed (exit 0)
- `pnpm check`: passed (lint ✔, format:check ✔, typecheck ✔, vitest 371/371 across 16 files incl. 23 CLI integration & snapshot tests ✔, build 6/6 ✔, exit 0)
- Sabotage repeated: disabled `MAX_TASK_DAYS` guard in `packages/cli/src/authoring.ts:64-69` → `vitest` failed (`FAIL packages/cli/src/commands.test.ts > task new > refuses a task above 2 days and asks agents for sub-points, files and an estimate`, exit 1); restored with `git checkout -- .`, worktree clean.
- Scope, branch name (`feat/cli`), Conventional Commits, temp-folder git repo isolation, and `AGENTS.md` rules verified; `coop serve --open`, manual shell runs (bash/PowerShell/cmd), Linux/macOS, and separate fresh `git clone` not checked.
