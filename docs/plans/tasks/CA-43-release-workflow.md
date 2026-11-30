---
id: CA-43
title: Release workflow: a version tag publishes to npm and creates a GitHub Release
area: Release
kind: task
parent:
origin: owner
status: todo
assignee:
author:
author_family:
reviewer:
reviewer_family:
depends_on: [CA-41]
blocked_by: []
files: [.github/workflows/**, packages/cli/package.json, packages/cli/scripts/**, docs/guides/**, README.md]
estimate: 1d
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# CA-43 — Release workflow: a version tag publishes to npm and creates a GitHub Release

Plan: [00-main-plan.md](../00-main-plan.md) §14, Q2. Common definition of done: [README](README.md#common-definition-of-done-every-task). Follows CA-41, which made the package (`pnpm release:pack`, `pnpm release:verify`).

## Goal

For the owner, a release is only "bump the version, push a tag `vX.Y.Z`". Users get it with `npx -y cooperationai` / `npm i -g cooperationai`, and the GitHub Release has the changes and the `.tgz`. The owner chose npm as the main channel and the GitHub Release as the release page and fallback (2026-11-30).

**On hold (owner, 2026-11-30):** the GitHub Actions minutes are used up, so no workflow runs for now. `v0.1.0` is released by hand (`pnpm release:pack`, `pnpm release:verify`, `gh release create`, `npm publish`), and pushes carry `[skip ci]` until the minutes are back.

## Scope

- [ ] `.github/workflows/release.yml` on `push: tags: ['v*']`. It checks that the tag equals `packages/cli/package.json` `version` (else fails before building), then runs `pnpm install --frozen-lockfile`, `pnpm check`, `pnpm release:pack`, `pnpm release:verify`
- [ ] Publish to npm with **trusted publishing** (OIDC, `permissions: id-token: write`, `npm publish --provenance --access public <tgz>`); no long-lived npm token in secrets. Skipped with a clear notice while the repository variable `NPM_PUBLISH` is not `true`, so the first releases can be GitHub-only
- [ ] Create the GitHub Release for the tag with notes generated from the commits since the previous tag and the `.tgz` attached (`permissions: contents: write`, `gh release create`). Re-running for an existing release fails clearly instead of overwriting
- [ ] Least privilege: workflow default `contents: read`; `contents: write` and `id-token: write` only on the publishing job; actions pinned by commit SHA as in `check.yml`
- [ ] Docs: "Publishing the package (owner)" in the EN/PL guides becomes "release a version": bump the version, tag, push. It lists the one-time owner steps (npm account, trusted publisher for `DawidJankowski00/CooperationAI` + `release.yml`, set `NPM_PUBLISH=true`) and the GitHub Release fallback install (`npm install -g <release .tgz URL>`, `npx -y --package <URL> coop help`)

## Definition of done (besides the common one)

- `actionlint` (or an equivalent check) passes on `release.yml`; a test or script check proves the tag/version guard: `v0.1.1` with version `0.1.0` → fails, matching → passes; sabotage of the guard → that check fails
- A dry run on a fork or with `workflow_dispatch` and `NPM_PUBLISH` unset creates a draft/pre-release with the `.tgz` and skips npm, or, if that cannot be run from here, the log says exactly which steps the owner must check on the first real tag
- Nothing is published or pushed by an agent: the first real tag and the npm settings are the owner's steps

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
