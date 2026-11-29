---
id: CA-12
title: Rules file, instruction stubs, worktrees and prompts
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
depends_on: [CA-11]
blocked_by: []
files: [packages/core/src/templates/**, packages/cli/src/worktree/**]
estimate: 1.5d
branch: feat/agent-rules
worktree: C:\dev\CooperationAI-wt\CA-12
round: 0
merged: 1c9f210
issue:
blocked_reason:
---

# CA-12 — Rules file, instruction stubs, worktrees and prompts

Plan: [00-main-plan.md](../00-main-plan.md) §9.3, §4.5. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

Every agent finds and loads the same rules automatically, also inside task worktrees.

## Scope

- [x] `.coop/AGENTS.md` template: roles, statuses, review rule, task creation and sizing (§4.5), log and review format, untrusted content
- [x] Root stubs created or managed block appended (CLAUDE.md `@import`, GEMINI.md `@import`, AGENTS.md pointer); owner text never changed
- [x] `coop worktree <id>`: worktree on a new branch with stubs pointing to the main checkout
- [x] Role prompt templates (author, reviewer, repair) PL/EN
- [x] Rules version stamp returned by hello

## Definition of done (besides the common one)

- Tests: existing CLAUDE.md content is byte-identical outside the managed block
- A worktree created by the command has stubs with the absolute path and nothing shows in `git status`

## Log (author)

Commits `23f5bf3` (feature) and `1f73c8f` (one more test) on `feat/agent-rules` (base `adfd2e7`), worktree `C:\dev\CooperationAI-wt\CA-12`.

**Done**
- `packages/core/src/templates/rules.ts` — `RULES_VERSION` (2), `NEVER_BREAK` (7 numbered rules), `renderRulesFile(ctx)` → `.coop/AGENTS.md`: a version line ("Managed by CooperationAI … rules version 2. Do not edit"), the rules that must never be broken, start of a session (hello, what waits, confirm the number of rules), tasks and statuses, author / reviewer / repair, creating and sizing tasks (§4.5: 0.5–1.5 d, > 2 d refused, 3–7 sub-points, files, definition of done, `coop_plan`, owner questions), untrusted content, where things are; it names the project's own `AGENTS.md` when there is one. `managedBlock()` (`@<path>` import for `CLAUDE.md` / `GEMINI.md`, "read this first" for `AGENTS.md`), `stubFile()`, `upsertManagedBlock()` (appends, or replaces an outdated block in place; the owner's text and line endings stay byte for byte), `rulesFileVersion()`.
- `packages/core/src/templates/agent-files.ts` — `writeRulesFile` (created; rewritten only when it is ours and outdated; a file without the version line is kept), `writeRootFiles(dir, { rulesPath, touchExisting })` (missing → stub; existing → managed block in the main checkout, left alone in a worktree), `ensureGitExcludes` (`.git/info/exclude`, shared by worktrees), `isTracked`.
- `packages/core/src/templates/prompts.ts` — `rolePrompt(author | reviewer | repair, en | pl, ctx)`: who the agent is and its family, read the rules and confirm the number (7), the MCP tools / CLI commands of the role, finish after one task (modelled on `gemini-prompt.md`). For Dispatch (CA-09).
- `coop connect` (CA-11 code) now writes the rules file and the root files: missing `AGENTS.md` / `CLAUDE.md` / `GEMINI.md` become stubs excluded locally (`/AGENTS.md` … in `.git/info/exclude`), existing ones get only the managed block (a versioned one then shows as modified — the owner commits or reverts it, Q4). A second run changes nothing (the identical-tree test of CA-11 still passes).
- `coop worktree <id> [--branch type/name] [--base]` (`packages/cli/src/worktree/`): `<repo>-wt/<id>` on a new branch from the current branch (default `feat/<title>`; a branch with the task id, a bad name or an existing branch is refused; a second worktree too); stubs for the root files missing in the worktree pointing to `<main checkout>/.coop/AGENTS.md` by absolute path (forward slashes, as Claude Code imports them), excluded; versioned root files untouched; `branch` and `worktree` recorded in the task file; an event logged.
- `coop_hello` (MCP) uses the core's `RULES_VERSION` and reads the project's `.coop/AGENTS.md`: `rules_file_version`, `rules_outdated` and a line telling the agent to ask for `coop connect` when the file is missing or older.

**Outside `files`**: `packages/cli/src/connect/connect.ts` and its test (the rules and root files are part of connecting), `packages/cli/src/run.ts` (`worktree`, `--branch`, `--base`, help), `packages/mcp/src/server.ts` and its test (rules version), `packages/core/src/index.ts`.

**Decisions**
- No junction/symlink of `.coop/` into worktrees (it would make relative paths work, but `git worktree remove` on Windows could follow it into the main checkout's board): stubs with the absolute path, as `new-worktree.ps1` did.
- Antigravity's `.agents/rules/coop.md` copy and the Claude Code `SessionStart` hook are adapter work (CA-14).
- The managed block points to `.coop/AGENTS.md` relatively, so a committed block works on every machine; inside a worktree an agent reaches the rules through the stubs, or through `coop_hello` (the MCP server finds the main checkout from a worktree).

**Tests** (+33): rules file (version, 7 numbered rules, every section of §9.3, own rules only when present, a foreign file is not ours); managed blocks (Claude/Gemini import vs AGENTS pointer, **owner text byte for byte incl. CRLF and no final newline — DoD**, outdated block replaced in place with text before and after kept, second run unchanged); prompts in EN and PL; connect with the new files (owner's `CLAUDE.md` gets only the block, `git status` shows only ` M CLAUDE.md`, stubs excluded) — three CA-11 tests updated to the new files; **worktree: stubs with the absolute path, `git status` empty, branch checked out, task file updated — DoD**; versioned `CLAUDE.md` left alone in the worktree (compared without line endings: this machine's git checks it out with CRLF); a stub the main checkout did not exclude; refusals; the board reached from the worktree; rules file refreshed from an older version, a foreign one kept; hello says missing / older / current.

**Sabotage** (after the commits, each restored with `git checkout -- <file>`, tree clean afterwards)
1. Owner text replaced by the block → `appends the block and leaves every byte of the owner's text as it was (DoD)` and the connect test (2 failed).
2. Worktree stubs not excluded → at first **not caught** (connect had already excluded the same names); test added (`1f73c8f`): `excludes a stub the main checkout did not need…` fails.
3. Worktree stubs with a relative path → `creates the worktree … nothing in git status (DoD)`.
4. Worktree changes versioned files → `leaves the project's versioned CLAUDE.md alone in the worktree`.
5. A rules file that is not ours overwritten → `rewrites a rules file from an older version, keeps one that is not ours`.
6. Hello never says the rules are outdated → `rules version at hello…`.
7. A branch named with the task id → `refuses a branch with the task id…`.
8. A rule dropped → `carries its version and the numbered rules agents confirm`.

**Checks**: `pnpm check` green (lint ✔ format ✔ typecheck ✔ test 504/504 ✔ build ✔ e2e 10/10 ✔); fresh clone of `1f73c8f` + `pnpm install --frozen-lockfile` (the shared store failed again as in CA-11; with a separate store) + `pnpm check` → exit 0.

Not checked: a real Claude Code / Gemini CLI session loading the rules through the stub or the managed block (CA-14 checks each tool in a fresh session); Linux/macOS paths.

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (antigravity, gemini)

Reviewed `23f5bf3` and `1f73c8f` (`git diff main...HEAD`, 13 files). Clean, well-tested implementation covering every item in the scope and Definition of Done: `.coop/AGENTS.md` template with version stamp and 7 numbered rules, byte-preserving managed blocks (including CRLF and missing trailing newline), `coop worktree` with absolute-path stubs excluded via shared `.git/info/exclude`, EN/PL role prompts, and `coop_hello` rules version reporting. No blocking findings; three minor nits:

1. [nit] `packages/core/src/templates/agent-files.ts:137` — `isTracked()` is exported but never called or tested in this diff; fine if intended for CA-14, otherwise unused code.
2. [nit] `packages/cli/src/worktree/worktree.ts:80` — `git(project.root, 'symbolic-ref', '--short', 'HEAD')` is not wrapped in `try/catch`; on a detached HEAD without `--base`, `coop worktree` throws an unhandled `execFileSync` error instead of a `CliError`.
3. [nit] `packages/core/src/templates/prompts.ts:24` — `${c.projectRoot}/${RULES_FILE}` mixes path separators when `projectRoot` contains backslashes on Windows (unlike `worktree.ts:91`, which normalizes `\\` to `/`).

Checks (in `C:\dev\CooperationAI-wt\CA-12`):
- `pnpm check` passed (lint ✔, format:check ✔, typecheck ✔, vitest 504/504 across 24 files ✔, build 6/6 ✔, Playwright e2e 10/10 ✔).
- Sabotages repeated and restored (`git checkout -- .`, `git status --short` clean):
  1. Skipped `ensureGitExcludes` in `packages/cli/src/worktree/worktree.ts:94` → `worktree.test.ts > excludes a stub the main checkout did not need: the owner keeps an unversioned CLAUDE.md` failed (`expected '?? CLAUDE.md\n' to be ''`).
  2. Hardcoded `eol = '\n'` in `packages/core/src/templates/rules.ts:137` → `templates.test.ts > appends the block and leaves every byte of the owner’s text as it was (DoD)` failed on CRLF mismatch.
- Not checked: separate fresh `git clone`, live Claude Code / Gemini CLI session loading the stubs, Linux/macOS paths.

Verdict: **done**.
