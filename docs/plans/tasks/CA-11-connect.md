---
id: CA-11
title: Connect: coop connect for a path or a git URL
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
depends_on: [CA-04, CA-10]
blocked_by: []
files: [packages/cli/src/connect/**, packages/core/src/detect/**]
estimate: 1.5d
branch: feat/connect
worktree: C:\dev\CooperationAI-wt\CA-11
round: 0
merged: 51691f5
issue:
blocked_reason:
---

# CA-11 — Connect: coop connect for a path or a git URL

Plan: [00-main-plan.md](../00-main-plan.md) §9.1. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

Connect any new or existing repository in one command, safely and repeatably.

## Scope

- [x] Git root detection; clone a URL into a confirmed folder; `git init` on request
- [x] `.coop/` scaffold and `.git/info/exclude` entries (never `.gitignore`)
- [x] Registry entry; stack detection (package files, project files, Docker, CI)
- [x] Detection of installed agent tools (via adapters' detect, stubbed until CA-14)
- [x] Report of created / changed / skipped; second run changes nothing

## Definition of done (besides the common one)

- Tests on: empty folder, existing repo with CLAUDE.md, repo without git, URL clone (local bare repo)
- Idempotency test: two runs, identical tree

## Log (author)

Commit `6b82701` on `feat/connect` (base `5a4809c`), worktree `C:\dev\CooperationAI-wt\CA-11`.

**Done**
- `coop connect [folder | git URL] [--into <folder>] [--init-git] [--prefix XX] [--json]` (`packages/cli/src/connect/connect.ts`, wired in `run.ts` before a project is opened; help updated):
  - **Git** (§9.1 step 1): a folder → its repository root (also from a sub-folder); a task **worktree is refused** with the main checkout named; a folder without git is **refused unless `--init-git`**; a URL (`https://`, `ssh://`, `git@host:`, `file://`) is **cloned only into the folder given with `--into`** — without it the command prints the exact line to confirm (`--into <cwd>/<name>`); a non-empty target folder is refused.
  - **Scaffold** (step 2, without the rules and agent files, which are CA-12): `.coop/`, `config.json` (prefix from the folder name — `CooperationAI` → `CA`, `demo-shop` → `DS`, or `--prefix` — tasks folder, plan file, detected stack), `plan.md` (name, the README's first prose paragraph, Goal, Open questions), `tasks/`, `tasks/_template.md`. Existing files are never rewritten; in an existing `config.json` only the managed `stack` key is refreshed, the prefix stays.
  - **`.git/info/exclude`** gets a commented `.coop/` line (local, shared by worktrees); `.gitignore` is never touched — after connecting, `git status` is empty.
  - **Registry** (step 3): `registerProject` (CA-04); the report says whether it was added or already there.
  - **Detection** (step 4, `packages/core/src/detect/`): `detectStack(root)` — every `package.json` in the top four levels (workspaces), lock files / `packageManager`, `.csproj` / `.sln(x)`, Python, Go, Rust, Maven, Gradle, PHP, Ruby, Dockerfile, compose files, Playwright config, GitHub Actions, GitLab CI, Azure Pipelines; dependency and build folders skipped. `detectAgentTools(env)` — commands on `PATH` (with `PATHEXT` on Windows) for Claude Code, Gemini CLI, Antigravity, Codex, OpenCode; a stub until the adapters of CA-14.
  - **Report**: created / changed / kept as it is (with the reason), stack, agent tools, registry, next steps; `--json` for scripts.
- **Test isolation** (my nit 7 on CA-04, promised for the next task using the registry): `vitest.setup.ts` (in `vitest.config.ts` `setupFiles`, typechecked) points `COOP_CONFIG_DIR`, `APPDATA` and `XDG_CONFIG_HOME` at a fresh temporary folder for every test file, so nothing a test forgets can reach the real `%APPDATA%`.

**Outside `files`**: `packages/cli/src/run.ts` (the `connect` command and its options), `packages/core/src/index.ts` (export), `vitest.config.ts`, `vitest.setup.ts`, `tsconfig.json` (typechecks the setup file).

**Found while testing**: .NET projects were missed at `src/<area>/<Project>/…` with a two-level scan (now four levels — JustMakeAwsomeCv has them at `src/backend/Jmac.Api/`); React/Vite were missed in monorepos because only the root `package.json` was read (now every workspace's). Read-only check on two real repositories: this one → Node.js, Playwright, pnpm, TypeScript, Vitest (+ React, Vite after the workspace fix); JustMakeAwsomeCv → .NET, GitHub Actions, Node.js, Playwright, pnpm, TypeScript (+ React, Vite).

**Tests** (17, real git repositories in temporary folders, registry in a temporary folder): existing repository with its own `CLAUDE.md` and `.gitignore` (both untouched, README description in the plan, stack, `git status` empty, board works, registered once); **second run → identical tree** (every file's bytes and `.git/info/exclude`), nothing created or changed, registry not duplicated; changed stack updates only the stack (prefix and the owner's plan kept); run in a sub-folder; worktree refused; **empty folder** refused without `--init-git` (nothing written) and connected with it; path that is not a folder; **URL from a local bare repository** (`file://`): asks where, clones into `--into` and connects (README description from the remote), never into a folder with files; prefix, README, stack (incl. a monorepo), agent tools on PATH, test isolation.

**Sabotage** (after the commit, each restored with `git checkout -- <file>`, tree clean afterwards)
1. Existing files overwritten → `a second run changes nothing (identical tree)…` and `…the prefix and the plan stay`.
2. Exclude line added on every run → the identical-tree test (2 failed).
3. Exclude written to `.gitignore` → `creates the .coop scaffold, excludes it locally…`.
4. `git init` without asking → `is refused without --init-git and changes nothing`.
5. URL cloned without a confirmed folder → `asks where to clone it`.
6. Clone into a folder with files → `never clones into a folder that has files`.
7. Worktree connected → `refuses a task worktree and names the main checkout`.
8. Stack rewritten on every run → the identical-tree test.
9. Only the root `package.json` read → `reads the dependencies of every workspace package.json`.
10. Setup file removed → `the machine config folder resolves to a temporary folder in every test…`; the real `%APPDATA%\CooperationAI` still does not exist after all ten.

**Checks**: `pnpm check` green in the worktree (lint ✔ format ✔ typecheck ✔ test 455/455 ✔ build ✔ e2e 10/10 ✔). Fresh clone of `6b82701`: `pnpm install --frozen-lockfile` failed **because of this machine's shared pnpm store** (`ERR_PNPM_UNEXPECTED_PKG_CONTENT_IN_STORE`: the store returns `pino@10.4.0` for `esquery@1.7.0`, also on a second try — not related to this branch); with a separate temporary store (`--store-dir`) the fresh clone installs and `pnpm check` → exit 0. The shared store was not touched (it serves other projects); it needs repairing by the owner.

Not checked: Linux/macOS (paths and `PATH` lookup), cloning over https or ssh (only `file://`), desktop apps without a command on PATH (CA-14).

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (antigravity, gemini)

No blocking findings. `coop connect` (path/sub-folder/worktree refusal, `--init-git`, URL clone with `--into` confirmation, `.coop/` scaffold, `.git/info/exclude` without touching `.gitignore`, idempotent re-run, registry registration, monorepo stack & PATH agent tool detection, and global `vitest.setup.ts` temp-dir isolation) is clean and thoroughly tested. Two minor non-blocking nits:

- [nit] `packages/cli/src/connect/connect.ts:130` — `existsSync(into) && readdirSync(into).length > 0` assumes `into` is a directory when it exists. **Failure scenario:** passing `--into` pointing to an existing regular file throws an unhandled `ENOTDIR` instead of a clean `CliError(EXIT.refused, ...)`.
- [nit] `packages/cli/src/connect/connect.ts:296` — `resolve(p.path).toLowerCase() === root.toLowerCase()` compares case-insensitively on every OS. **Failure scenario:** on case-sensitive Linux filesystems, `/work/App` and `/work/app` would report `added: false` even though `registerProject` treats them as distinct paths on non-`win32`.

**Checks** (in `C:\dev\CooperationAI-wt\CA-11`, commit `6b82701`):
- `pnpm install --frozen-lockfile`: passed (exit 0)
- `pnpm check`: passed (lint ✔, format:check ✔, typecheck root+web ✔, vitest 455/455 across 19 files incl. 17 connect & detect tests ✔, build 6/6 ✔, Playwright e2e 10/10 ✔, exit 0)
- Sabotage repeated: disabled worktree check `common !== own` in `packages/cli/src/connect/connect.ts:171-176` → `vitest` failed (`FAIL packages/cli/src/connect/connect.test.ts > an existing repository with its own CLAUDE.md > refuses a task worktree and names the main checkout`, exit 1); restored with `git checkout -- .`, worktree clean.
- Scope, branch name (`feat/connect`), Conventional Commit, temp-folder isolation (`vitest.setup.ts`), and `AGENTS.md` rules verified; Linux/macOS, https/ssh cloning, and separate fresh `git clone` not checked.
