---
id: CA-00
title: Monorepo, tooling and local checks
area: Foundation
kind: task
parent:
origin: owner
status: todo
assignee:
author:
author_family:
reviewer:
reviewer_family:
depends_on: []
blocked_by: []
files: [package.json, pnpm-workspace.yaml, tsconfig*.json, packages/*/package.json, eslint.config.*, vitest.*]
estimate: 0.5d
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# CA-00 — Monorepo, tooling and local checks

Plan: [00-main-plan.md](../00-main-plan.md) §3. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

A pnpm workspace with the packages of §3 as empty shells, strict TypeScript and one command that runs every local check.

## Scope

- [ ] pnpm workspace with `core`, `server`, `web`, `mcp`, `adapters`, `cli` packages (empty entry points)
- [ ] TypeScript strict, ESM, shared `tsconfig.base.json`
- [ ] ESLint + Prettier, vitest, `pnpm check` = lint + typecheck + test + build
- [ ] Node version pinned (`engines`, `.nvmrc`), pnpm via `packageManager`
- [ ] `AGENTS.md` "Local checks" section updated with the real commands

## Definition of done (besides the common one)

- `pnpm install && pnpm check` passes on a clean clone on Windows
- A deliberately broken type in one package makes `pnpm check` fail (sabotage in the log)

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
