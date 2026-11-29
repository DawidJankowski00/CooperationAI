---
id: CA-17
title: Skill search: stack scan, trusted sources, proposals
area: Skills
kind: task
parent:
origin: owner
status: todo
assignee:
author:
author_family:
reviewer:
reviewer_family:
depends_on: [CA-16, CA-07]
blocked_by: [Q1]
files: [packages/core/src/skills/**, packages/web/src/skills/**]
estimate: 2d
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# CA-17 — Skill search: stack scan, trusted sources, proposals

Plan: [00-main-plan.md](../00-main-plan.md) §10.2–10.3. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

Find skills that fit the project, install trusted ones automatically and propose the rest.

## Scope

- [ ] Search through `npx skills find` (skills.sh) and the trusted repositories
- [ ] Ranking by stack fit; auto-install from trusted sources pinned to a commit; nothing executed
- [ ] Proposals with source, preview and file list; skills with scripts flagged
- [ ] `coop_request_skill` from agents; Skills page with install, update (diff) and remove

## Definition of done (besides the common one)

- Tests with a local fake source (no network in tests)
- A skill from an untrusted source is never installed without a click (test + sabotage)

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
