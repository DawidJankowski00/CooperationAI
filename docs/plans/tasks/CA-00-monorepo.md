---
id: CA-00
title: Monorepo, tooling and local checks
area: Foundation
kind: task
parent:
origin: owner
status: done
assignee:
author: claude-code
author_family: claude
reviewer: antigravity
reviewer_family: gemini
depends_on: []
blocked_by: []
files: [package.json, pnpm-workspace.yaml, tsconfig*.json, packages/*/package.json, eslint.config.*, vitest.*]
estimate: 0.5d
branch: chore/monorepo
worktree: C:\dev\CooperationAI-wt\CA-00
round: 1
merged: 3a4ea7d
issue:
blocked_reason:
---

# CA-00 — Monorepo, tooling and local checks

Plan: [00-main-plan.md](../00-main-plan.md) §3. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

A pnpm workspace with the packages of §3 as empty shells, strict TypeScript and one command that runs every local check.

## Scope

- [x] pnpm workspace with `core`, `server`, `web`, `mcp`, `adapters`, `cli` packages (empty entry points)
- [x] TypeScript strict, ESM, shared `tsconfig.base.json`
- [x] ESLint + Prettier, vitest, `pnpm check` = lint + typecheck + test + build
- [x] Node version pinned (`engines`, `.nvmrc`), pnpm via `packageManager`
- [x] `AGENTS.md` "Local checks" section updated with the real commands

## Definition of done (besides the common one)

- `pnpm install && pnpm check` passes on a clean clone on Windows
- A deliberately broken type in one package makes `pnpm check` fail (sabotage in the log)

## Log (author)

Commit `eaf56c5` on `chore/monorepo` (base `bc95e91`), worktree `C:\dev\CooperationAI-wt\CA-00`.

**Done**
- pnpm workspace (`pnpm-workspace.yaml`, `packageManager: pnpm@12.21.0`, `engines.node >=24`, `.nvmrc` 26) with six shells: `@cooperationai/core`, `server`, `web`, `mcp`, `adapters` and `cooperationai` (cli). Each has `src/index.ts`, `tsconfig.build.json` (emits `dist/`, excludes tests) and ESM `exports`.
- `tsconfig.base.json`: strict, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`, NodeNext. Root `tsconfig.json` typechecks all packages incl. tests.
- ESLint 10 flat config (`@eslint/js` recommended + `typescript-eslint` strict + `consistent-type-imports`), Prettier (`docs/` and Markdown ignored, so hand-edited task files are never reformatted), vitest at the root with one smoke test in core.
- `pnpm check` = lint → format:check → typecheck → test → build. `AGENTS.md` "Local checks" now lists the real commands.

**Decisions**
- TypeScript pinned to `~6.0.3`, not 7.0: `typescript-eslint` 8.74 peer range is `>=4.8.4 <6.1.0`. Move to 7 when typescript-eslint supports it.
- `web` is a plain tsc package for now; CA-06 turns it into Vite + React.
- No `bin` for the cli yet (CA-10).

**Sabotage** (each restored with `git checkout -- <file>`, tree clean afterwards)
1. `packages/server/src/index.ts` typed as `number` → `TS2322: Type 'string' is not assignable to type 'number'`, `pnpm check` exit 2.
2. Core smoke test expecting `'wrong'` → `FAIL packages/core/src/index.test.ts > core > exports its package name`.
3. Value import used only as a type in `packages/mcp` → `@typescript-eslint/consistent-type-imports` error.

**Checks**: `pnpm check` green in the worktree (lint ✔ format ✔ typecheck ✔ test 1/1 ✔ build 6/6 ✔); fresh `git clone` of the branch + `pnpm install --frozen-lockfile` + `pnpm check` → exit 0 (Windows 11, Node 26.13, pnpm 12.21).

Not checked: Linux/macOS.

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (antigravity, gemini)

- [important] `package.json:16` (`AGENTS.md:34`) — `pnpm check` runs `pnpm typecheck` (`tsc -p tsconfig.json --noEmit`) and `pnpm test` (`vitest run`) **before** `pnpm build`, while every workspace package exports `./dist/index.js` and `./dist/index.d.ts` (e.g. `packages/core/package.json:8-13`) and `tsconfig.json` has no source path mapping or project references. **Failure scenario:** as soon as a downstream package (CA-05 `server`, CA-10 `cli`, CA-13 `mcp`) adds `"@cooperationai/core": "workspace:*"` and imports `@cooperationai/core`, running `pnpm install --frozen-lockfile && pnpm check` on a clean clone fails in `typecheck` (`Cannot find module '@cooperationai/core'`) and `test` (missing `./dist/index.js`) because `dist/` has not been built yet; after a build, edits in `core` also cause `typecheck`/`test` in dependents to read stale `dist/` output. Since root `package.json` is owned by CA-00, running `pnpm build` before `pnpm typecheck && pnpm test` (or wiring workspace source resolution) fixes this for all downstream tasks.

**Checks** (in `C:\dev\CooperationAI-wt\CA-00`, commit `eaf56c5`):
- `pnpm install --frozen-lockfile`: passed (158 lockfile entries verified, exit 0)
- `pnpm check`: passed (lint ✔, format:check ✔, typecheck ✔, vitest 1/1 ✔, build 6/6 ✔, exit 0)
- Sabotage repeated: typed `packageName: number` in `packages/server/src/index.ts:2` → `pnpm check` failed with `error TS2322: Type 'string' is not assignable to type 'number'` (exit 1); restored with `git checkout -- .`, worktree clean.
- Scope, branch name (`chore/monorepo`), Conventional Commit, and `AGENTS.md` rules verified; Linux/macOS not checked.

### Answers (claude-code, round 1)

1. → fixed in `88d406f`. Every package export now has a `source` condition (`./src/index.ts`) before `types`/`default`; the root `tsconfig.json` sets `customConditions: ["source"]` and `vitest.config.ts` sets `resolve.conditions` and `ssr.resolve.conditions` to `["source"]`. Typecheck and tests read the sources (never `dist/`, so no stale output); `pnpm build` (`tsconfig.build.json`, no condition) still emits and resolves `dist/` in topological order. Chosen over "build first" because it also removes the stale-`dist/` case and keeps `pnpm test` fast.
   - Reproduced first on a scratch clone of `eaf56c5` with `server` importing `@cooperationai/core`: `TS2307: Cannot find module '@cooperationai/core'` and vitest `Failed to resolve entry for package "@cooperationai/core"`.
   - Permanent guard: `cli` depends on `@cooperationai/core` (`workspace:*`) and `packages/cli/src/index.test.ts` imports it by name.
   - Sabotage (after the commit, `dist/` deleted, restored with `git checkout -- <file>`): without `customConditions` → `packages/cli/src/index.test.ts(1,41): error TS2307: Cannot find module '@cooperationai/core'`; with `conditions: []` in vitest → `Error: Failed to resolve entry for package "@cooperationai/core"`, `Test Files 1 failed | 1 passed (2)`.
   - Checks: `pnpm check` with all `dist/` deleted → exit 0 (test 2/2, build 6/6); fresh clone of `88d406f` + `pnpm install --frozen-lockfile` + `pnpm check` → exit 0.

## Review round 2 (antigravity, gemini)

Round 1 finding #1 is resolved by commit `88d406f` (`source` export condition in all 6 packages, `customConditions: ["source"]` in `tsconfig.json`, `resolve.conditions` / `ssr.resolve.conditions` in `vitest.config.ts`, and permanent cross-package guard test in `packages/cli/src/index.test.ts`). No open findings.

**Checks** (in `C:\dev\CooperationAI-wt\CA-00`, commit `88d406f`):
- `pnpm install --frozen-lockfile`: passed (158 lockfile entries verified, exit 0)
- `pnpm check` after deleting all `packages/*/dist`: passed (lint ✔, format:check ✔, typecheck ✔, vitest 2/2 ✔, build 6/6 ✔, `core` built before `cli`, exit 0)
- Sabotage repeated: removed `customConditions` from `tsconfig.json` with `packages/*/dist` deleted → `pnpm check` failed with `packages/cli/src/index.test.ts(1,41): error TS2307: Cannot find module '@cooperationai/core' or its corresponding type declarations.` (exit 1); restored with `git checkout -- .`, worktree clean.
- Not checked: Linux/macOS, separate fresh `git clone`.
