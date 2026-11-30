---
id: CA-41
title: Publish cooperationai for npx and npm install
area: Release
kind: task
parent:
origin: agent:antigravity
status: in_progress
assignee:
author: claude-code
author_family: claude
reviewer:
reviewer_family:
depends_on: [CA-22]
blocked_by: []
files: [package.json, packages/cli/**, packages/adapters/src/skills/skill-files.ts, README.md, docs/guides/**, .github/workflows/**]
estimate: 0.5d
branch: build/npm-package
worktree: C:\dev\CooperationAI-wt\CA-41
round: 0
merged:
issue:
blocked_reason:
---

# CA-41 — Publish cooperationai for npx and npm install

Plan: [00-main-plan.md](../00-main-plan.md) §14, Q2. Common definition of done: [README](README.md#common-definition-of-done-every-task). Found in the review of CA-22.

## Goal

Anyone can run `npx -y cooperationai` (or `npx -y github:DawidJankowski00/CooperationAI` once public) without cloning and building the monorepo by hand.

## Scope

- [ ] Decide and implement standalone packaging of `cooperationai` (no `workspace:*` specifiers in the published tarball, bundled `dist/web/` assets)
- [ ] Verify `npm pack` + installing the resulting tarball into a clean temporary `npm_config_prefix` runs `coop --help` and `coop serve` with the web app
- [ ] Update `README.md` and EN/PL install guides with the verified `npx` / `npm` command

## Definition of done (besides the common one)

- Clean-prefix install test from the packed tarball runs `coop --help` and serves the built web app on `127.0.0.1`
- Sabotage (removing `dist/web` or leaving `workspace:*`) fails the packaging check

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
