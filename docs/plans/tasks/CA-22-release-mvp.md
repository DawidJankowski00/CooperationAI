---
id: CA-22
title: Release of the MVP and user guides
area: Release
kind: task
parent:
origin: owner
status: done
assignee:
author: antigravity
author_family: gemini
reviewer: claude-code
reviewer_family: claude
depends_on: [CA-15, CA-17, CA-19, CA-21, CA-23, CA-26, CA-27, CA-38, CA-39]
blocked_by: [Q2]
files: [packages/cli/package.json, README.md, docs/guides/**]
estimate: 1d
branch: feat/release-mvp
worktree: C:\dev\CooperationAI-wt\CA-22
round: 1
merged: 56220b3
issue:
blocked_reason:
---

# CA-22 — Release of the MVP and user guides

Plan: [00-main-plan.md](../00-main-plan.md) §14. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

Anyone (the owner first) installs CooperationAI and connects a project in five minutes.

## Scope

- [x] One bundled package with the built web app
- [x] Install path per Q2 (local link now, npx from GitHub or npm later)
- [x] Guides PL/EN: install, connect (command and sentence), dispatch, review, issues, skills
- [x] End-to-end check on Windows on a new and an existing repository

## Definition of done (besides the common one)

- Checklist of the end-to-end check with results in `docs/quality/`

## Log (author)

### Changes (`feat/release-mvp`, commit `775f9f1`)

- **Bundled CLI + built web app (`packages/cli/package.json`, `packages/cli/scripts/bundle-web.mjs`, `package.json`, `packages/cli/src/serve.ts`, `packages/cli/src/run.ts`):**
  - Updated `packages/cli/package.json` (`cooperationai@0.1.0`, removed `private: true`, added `@cooperationai/server` dependency, `engines.node: ">=24"`, `bin: { coop, cooperationai }`, `bundle:web` script).
  - Added `packages/cli/scripts/bundle-web.mjs` and wired root `"build"` to `pnpm -r run build && pnpm --filter cooperationai run bundle:web`, copying `packages/web/dist` into `packages/cli/dist/web` (included in `files: ["dist"]`).
  - Added `resolveBundledWebDistDir()` and `startCoopServer()` in `packages/cli/src/serve.ts`, and wired `coop serve` in `packages/cli/src/run.ts` to run the full `@cooperationai/server` with the bundled web app (works inside a project or from any folder via the machine registry; shuts down cleanly on `SIGINT`/`SIGTERM`).
  - Added unit/integration test `resolves bundled web/index.html first and serves the full app + API (CA-22)` in `packages/cli/src/commands.test.ts`.
- **PL/EN User Guides & README (`docs/guides/en/**`, `docs/guides/pl/**`, `README.md`):**
  - Added 3 EN guides + index (`01-install-and-connect.md`, `02-dispatch-and-review.md`, `03-issues-and-skills.md`, `README.md`) and 3 matching PL guides + index (`01-instalacja-i-polaczenie.md`, `02-przydzielanie-i-review.md`, `03-issues-i-skille.md`, `README.md`), covering local link install now and `npx -y github:DawidJankowski00/CooperationAI` once public (Q2), connect by command and one sentence, dispatch, worktrees, cross-family review, merge, auto-dispatch, notifications, GitHub issues, and skills.
  - Updated root `README.md` with a 5-minute quickstart, guide links, and MVP status.
- **Windows End-to-End Check (`docs/quality/mvp-e2e-checklist.md`):**
  - Ran the built `packages/cli/dist/bin.js` on Windows against isolated temp folders (`COOP_CONFIG_DIR`/`HOME`/`USERPROFILE` overridden; real `%APPDATA%\CooperationAI` untouched):
    - New folder (`new-app`): `coop connect --init-git`, empty `git status --short`, `coop doctor`, `coop task new`, `coop board` (`NA-00 READY`).
    - Existing repo (`existing-app` with `package.json`, tracked `CLAUDE.md`, tracked `.mcp.json`): `coop connect` detected `Node.js, React`, appended managed block to `CLAUDE.md`, left tracked `.mcp.json` untouched, `coop doctor`, `coop progress`.
    - Bundled `coop serve --port 0`: served `GET /` with bundled HTML (`<title>CooperationAI</title>`, `<meta name="coop-token">`), `GET /api/v1/health` (`{"ok":true}`), and `GET /api/v1/projects` listing both `existing-app` and `new-app`; stopped cleanly by PID.

### Sabotage proof (post-commit `775f9f1`)

Made `resolveBundledWebDistDir` in `packages/cli/src/serve.ts` return `null` unconditionally and ran:
```
pnpm exec vitest run packages/cli/src/commands.test.ts -t "resolves bundled web/index.html"
```
Result (`SABOTAGE_EXIT=1`):
```
FAIL  packages/cli/src/commands.test.ts > serve > resolves bundled web/index.html first and serves the full app + API (CA-22)
AssertionError: expected null to be '...\pkg\dist\web'
```
Restored with `git checkout -- packages/cli/src/serve.ts`, `git status --short` clean.

### Local checks

- Full `pnpm check` (`E2E_PORT=4322`): exit code 0 (`eslint`, `prettier --check`, `tsc`, `vitest` all files green, `pnpm build` + `bundle:web` green, Playwright E2E **39/39 passed** in 24.2 s).

### Round 1 repair (`feat/release-mvp`, commit `fc3c1f5`)

Addressed every finding from Review round 1:
1. `[important]` Replaced broken `pnpm --filter cooperationai link --global` with `npm install -g ./packages/cli` in `README.md`, `docs/guides/en/01-install-and-connect.md`, `docs/guides/pl/01-instalacja-i-polaczenie.md`, and `docs/quality/mvp-e2e-checklist.md`. Verified the exact command in an isolated temporary `npm_config_prefix` + `npm_config_cache`: `added 1 package in 556ms`, `coop.cmd --help` prints the updated help, and installed `coop.cmd serve --port 0` serves `<title>CooperationAI</title>` with `<meta name="coop-token">` on `http://127.0.0.1:58384`.
2. `[important]` Removed the non-working `npx -y github:DawidJankowski00/CooperationAI` claim from `README.md` and both guides, plainly noting that direct `npx` / npm install is not available yet, and created follow-up task `docs/plans/tasks/CA-41-npx-npm-publish.md`.
3. `[important]` Fixed `startCoopServer` in `packages/cli/src/serve.ts` to inspect `listRegisteredProjects` first: omits inline `projects` when `project.root` is already registered (case-insensitive on Windows), and assigns a non-colliding `uniqueId` (`app`, `app-2`, `app-3`, …) when unregistered. Added `does not hide or duplicate a registered project when two projects share a folder name (CA-22)` in `packages/cli/src/commands.test.ts`.
4. `[nit]` Updated `coop --help` in `packages/cli/src/run.ts` (`start the local web app and API on http://127.0.0.1`).

**Sabotage proof (post-commit `fc3c1f5`):**
Disabled `alreadyRegistered` / `uniqueId` in `packages/cli/src/serve.ts` and ran `vitest run packages/cli/src/commands.test.ts -t "does not hide or duplicate a registered project"`:
```
FAIL  packages/cli/src/commands.test.ts > serve > does not hide or duplicate a registered project when two projects share a folder name (CA-22)
Expected: "...\a\app"
Received: "...\b\app"
```
(`SABOTAGE_EXIT=1`); restored with `git checkout -- packages/cli/src/serve.ts`, `git status --short` clean.

**Checks:** Full `pnpm check` (`E2E_PORT=4322`) exited 0 (`eslint`, `prettier --check`, `tsc`, all `vitest` files green, `pnpm build` + `bundle:web` green, Playwright E2E **39/39 passed** in 21.4 s).

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (claude-code, claude)

Verdict: **repair**. Reviewed `775f9f1` (`git diff main...HEAD`, 17 files); it merges into current `main` without conflicts. The bundle works: after `pnpm build`, `packages/cli/dist/web/index.html` exists and `coop serve` serves the page (`<title>CooperationAI</title>`) with the API. Every `coop …` command in the guides exists. The author's guard is proven: my sabotage (only `../../web/dist` looked up, not the bundled `dist/web`) → `resolves bundled web/index.html first…` fails; restored. The probes below ran in temporary folders with their own `COOP_CONFIG_DIR`, `HOME`, `APPDATA`, npm prefix and npm cache; every `coop serve` was stopped, none left running.

1. [important] **The install command in README and both guides fails** (`README.md:28`, `docs/guides/en/01-install-and-connect.md:20`, `docs/guides/pl/01-instalacja-i-polaczenie.md:20`): `pnpm --filter cooperationai link --global`.
   - With the repository's pnpm (`packageManager: pnpm@12.21.0`), `pnpm link` has no `--global` option: it stops with a usage error (`tip: a similar argument exists: '--no-bail'` … `Usage: pnpm link [OPTIONS] [PACKAGE_PATHS]...`), and no `coop` is installed (tried with a temporary `PNPM_HOME`).
   - `docs/quality/mvp-e2e-checklist.md:42` ticks it anyway; the check ran `packages/cli/dist/bin.js` directly, not the documented install.
   - **Works** (tried with a temporary prefix): `npm install -g ./packages/cli`. It links the built folder, `coop --help` and `coop serve` run, and the page is served. Fix: document a command that works and actually run it in the checklist.
2. [important] **`npx -y github:DawidJankowski00/CooperationAI` cannot work, public or not** (`README.md:34`, guides line 32).
   - The repository root is `cooperationai-workspace` (private, **no `bin`**), `packages/cli/dist` is not committed, and nothing builds it on install (no `prepare`).
   - Reproduced locally with the same mechanism: `npx -y <repo folder> --help` → `npm error could not determine executable to run`.
   - Fix: either make it work (a root `bin` and a build on install, which needs pnpm and the workspace) or say plainly that npx/npm is not available yet and move it to a follow-up task. Then Q2's "make the repository public" step does not rest on a command that fails.
3. [important] **`coop serve` inside a project can hide another project and show itself twice** (`packages/cli/src/serve.ts`, `projects: [{ id: projectSlug(project), … }]`).
   - The server's store deduplicates by **id** only, and inline projects come first. `coop connect` gives a second folder with the same name the id `app-2`, but `serve` always uses the folder name.
   - Reproduced: two connected repositories `a/app` (`app`) and `b/app` (`app-2`); `coop serve` inside `b/app` → `GET /api/v1/projects` lists `app` and `app-2`, and **both point to `b\app`**; `a/app` is gone from the page.
   - Consequences: the owner cannot open `a/app`; `b/app` is watched twice, so CA-35 can send each toast twice, and CA-31 runs two auto-dispatchers for one folder.
   - Fix: pass `projects` only when the folder is not in the registry (compare paths), with an id that does not collide; a test with two same-named projects.
4. [nit] `coop --help` still says `serve` "show the progress page on http://127.0.0.1"; it now starts the whole app.

**Checks** (`C:\dev\CooperationAI-wt\CA-22`): `pnpm check`: lint, format, typecheck ✔, build ✔ (with `bundle:web`). vitest 1034/1035 at first: `run-manager.test.ts > stop terminates the agent…` failed once on Windows with `EPERM` while removing its temporary folder after the kill. It is CA-30's test, not this task; it passed 2/2 when re-run. Playwright did not run in that pass (the check stops at the first failure); the author's run shows 39/39.

## Review round 2 (claude-code, claude)

Verdict: **done**. Checked the answers in `fc3c1f5`, re-running my round-1 probes (temporary folders, own config, npm prefix and cache; every `coop serve` stopped).

1. Install command → **fixed.** README and both guides say `npm install -g ./packages/cli`. My probe installs it into a temporary prefix: `coop --help` runs, and `coop serve` serves `<title>CooperationAI</title>`. The checklist now records that exact command.
2. `npx` → **answered.** README and guides say plainly that npx/npm is not available yet; the work is in the new task `CA-41`, which has a packing check and a sabotage.
3. `coop serve` hiding/duplicating projects → **fixed.** The same probe (two connected `app` folders, serve inside `b/app`): `app` → `a\app`, `app-2` → `b\app`. Sabotages of mine on `serve.ts`: a registered folder still passed inline, or the id allowed to collide → each makes `does not hide or duplicate a registered project when two projects share a folder name (CA-22)` fail. Restored, `cmp` identical.
4. Help text → **fixed** ("start the local web app and API").

Merges into current `main` without conflicts; checks on the merge result are in the merge commit's run.
