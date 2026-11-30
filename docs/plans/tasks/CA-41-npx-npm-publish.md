---
id: CA-41
title: Publish cooperationai for npx and npm install
area: Release
kind: task
parent:
origin: agent:antigravity
status: done
assignee:
author: claude-code
author_family: claude
reviewer: antigravity
reviewer_family: gemini
depends_on: [CA-22]
blocked_by: []
files: [package.json, packages/cli/**, packages/adapters/src/skills/skill-files.ts, README.md, docs/guides/**, .github/workflows/**]
estimate: 0.5d
branch: build/npm-package
worktree: C:\dev\CooperationAI-wt\CA-41
round: 1
merged: 8a1cd4f
issue:
blocked_reason:
---

# CA-41 — Publish cooperationai for npx and npm install

Plan: [00-main-plan.md](../00-main-plan.md) §14, Q2. Common definition of done: [README](README.md#common-definition-of-done-every-task). Found in the review of CA-22.

## Goal

Anyone can run `npx -y cooperationai` (or `npx -y github:DawidJankowski00/CooperationAI` once public) without cloning and building the monorepo by hand.

## Scope

- [x] Decide and implement standalone packaging of `cooperationai` (no `workspace:*` specifiers in the published tarball, bundled `dist/web/` assets)
- [x] Verify `npm pack` + installing the resulting tarball into a clean temporary `npm_config_prefix` runs `coop --help` and `coop serve` with the web app
- [x] Update `README.md` and EN/PL install guides with the verified `npx` / `npm` command

## Definition of done (besides the common one)

- Clean-prefix install test from the packed tarball runs `coop --help` and serves the built web app on `127.0.0.1`
- Sabotage (removing `dist/web` or leaving `workspace:*`) fails the packaging check

## Log (author)

Branch `build/npm-package`, worktree `C:\dev\CooperationAI-wt\CA-41`, base `3abf83e`. `files` widened when taking it: `packages/cli/**` (scripts, release check), `packages/adapters/src/skills/skill-files.ts` (own skills from the bundle), `.github/workflows/**` (CI job).

### Decision
**One bundled package**, not publishing the workspace packages:
- `pnpm release:pack` (`packages/cli/scripts/pack-release.mjs`) bundles the built CLI with esbuild into one `bin.js`, with `@cooperationai/core|adapters|server|mcp` inlined.
- Only the real npm dependencies stay external (`@fastify/static`, `@modelcontextprotocol/sdk`, `fastify`, `zod`), collected from the workspace `package.json`s. The script fails if `bin.js` imports any package that is not declared.
- Next to `bin.js`: `web/` (the built app), `skills/` (the own skills) and README; a generated `package.json` (`bin: coop, cooperationai`, `engines.node >=24`). Then `npm pack` → `packages/cli/cooperationai-<version>.tgz` (~260 kB).
- `npx github:…` is not made to work: the repository is a pnpm workspace that must be built first. The guides say so and offer npm (`npx -y cooperationai`) and the `.tgz` (`npx -y --package <tgz> coop …`). **Publishing to npm is the owner's step** (npm account); nothing was published.

### What was done
- `packages/cli/src/release/check.ts`: `checkReleaseFolder(dir)` refuses:
  - a `workspace:` range or an `@cooperationai/*` dependency;
  - a private package, or a missing `bin.coop`/`bin.cooperationai`;
  - a `bin.js` without the node shebang or still importing `@cooperationai/*`;
  - a missing `web/index.html` or any of the four own skills.

  `releaseDependencies(...)` collects the npm dependencies. Both are exported from the CLI package; the pack script runs the check before `npm pack`.
- `packages/cli/scripts/verify-release.mjs` (`pnpm release:verify`): installs the tarball into a **clean temporary prefix with an empty npm cache**, with its own HOME/APPDATA/`COOP_CONFIG_DIR` and a fake `claude` on PATH. It checks `coop --help`, `coop connect --init-git`, the own skills installed, `coop serve` serving `<title>CooperationAI</title>` and listing the project. Only the server it started is stopped, by PID tree; the temporary folder is removed.
- **Found along the way:** `ownSkillsDir()` assumed the repository layout (four folders up), so from the bundle `coop connect`/`coop setup` would have installed no own skills. It now takes `skills/` next to the bundled `bin.js` first (`packages/adapters/src/skills/skill-files.ts`, with a test).
- Root scripts `release:pack`, `release:verify`. `.gitignore` and the ESLint ignore cover `packages/cli/release/` and the `.tgz`. `esbuild@0.28.2` (already in the lockfile through Vite) is a dev dependency of the CLI.
- CI: a new `package` job in `.github/workflows/check.yml` runs `release:pack` and `release:verify` on every PR, where the network is available.
- Docs: README and EN/PL install guides cover npm (after publishing), a `.tgz` (`npm install -g` / `npx -y --package … coop`), why `npx github:` does not work, and "Publishing the package (owner)". `docs/quality/mvp-e2e-checklist.md` has a CA-41 section with the results.

### Checks of the package (Windows, Node v26.13.0, npm 11.20.0)
- `pnpm release:verify`: 6/6 ok (install from tarball, help, connect, own skills, serve page, project listed). No process left afterwards.
- `npx -y --package <tgz> coop help` with an empty temporary cache: prints the help. Plain `npx -y <tgz> help` runs nothing: npm takes the path as the command, so the guides use `--package`.

### Sabotage proofs (each restored, `cmp` identical)
1. The check ignores `workspace:` ranges → `refuses workspace ranges and unpublished @cooperationai packages` fails.
2. The check ignores a missing `web/index.html` → `refuses a release without the web app or an own skill` fails.
3. `ownSkillsDir` ignores the bundled `skills/` → `uses skills/ next to the bundled bin.js…` fails.
4. The pack script does not copy `web/` → `pnpm release:pack` stops: `the release folder is not publishable: web/index.html is missing`.
5. The pack script leaves `"@cooperationai/core": "workspace:*"` in the package → it stops with both problems listed.

### Local checks
`pnpm check` in the worktree: exit 0. lint ✔, format ✔, typecheck ✔, vitest 46 files / 1043 tests ✔, build ✔, Playwright 39/39 in 24.5 s. One earlier run failed only on `run-manager.test.ts > stop terminates the agent…` with `EPERM` while removing its temporary folder: CA-30's test, flaky on Windows, not this task. It is now CA-42.

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (antigravity, gemini)

Verdict: **done**. Reviewed `git diff main...HEAD` (commit `2625076`, 20 files) against Scope, Definition of done, and `AGENTS.md`.

- Standalone bundling in `packages/cli/scripts/pack-release.mjs` is clean and thorough: inlines `@cooperationai/*` into one `bin.js`, verifies every remaining external import is a Node built-in or declared npm dependency, copies `web/`, all 4 own skills, and `README.md`, runs `checkReleaseFolder` before `npm pack`, and produces `cooperationai-0.1.0.tgz`.
- Great catch fixing `ownSkillsDir()` in `packages/adapters/src/skills/skill-files.ts` so the bundled package finds `skills/` next to `bin.js`.
- `packages/cli/scripts/verify-release.mjs` isolates `HOME`/`USERPROFILE`/`APPDATA`/`COOP_CONFIG_DIR`/`npm_config_cache` in a temp folder, stops only the server it started by PID tree, and cleans up after itself.
- **Checks (in `C:\dev\CooperationAI-wt\CA-41`):**
  - `pnpm check` (`E2E_PORT=4341`): exit 0 — lint, format:check, typecheck, vitest 46/46 files / 1043 tests, build, Playwright E2E 39/39 in 22.0 s.
  - `pnpm release:pack` + `pnpm release:verify`: exit 0, 6/6 checks ok (`installs from the tarball into a clean prefix`, `coop --help`, `coop connect --init-git`, `own skills installed by coop connect`, `coop serve serves the web app`, `coop serve lists the connected project`), `git status --short` clean.
- **Sabotage repeated:** disabled `if (!existsSync(join(dir, 'web', 'index.html')))` in `packages/cli/src/release/check.ts:52` → `check.test.ts > refuses a release without the web app or an own skill` failed (`SABOTAGE_EXIT=1`); restored with `git checkout --`, `git status --short` clean.
- No blocking findings.
