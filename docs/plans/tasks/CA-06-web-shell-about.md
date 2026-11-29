---
id: CA-06
title: Web app: shell, PL/EN, theme and the About page
area: Web app
kind: task
parent:
origin: owner
status: todo
assignee:
author:
author_family:
reviewer:
reviewer_family:
depends_on: [CA-01]
blocked_by: []
files: [packages/web/src/app/**, packages/web/src/about/**, packages/web/src/i18n/**]
estimate: 1d
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# CA-06 — Web app: shell, PL/EN, theme and the About page

Plan: [00-main-plan.md](../00-main-plan.md) §5.1. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

The page skeleton every view lives in, and the About view.

## Scope

- [ ] Vite + React + TypeScript, router, project switcher
- [ ] i18n PL/EN with a switch, light/dark from the system with an override
- [ ] Typed API client generated from the core types (mock server for development)
- [ ] About: description, repository, stack, agents and how they connect, rules in short, "connect another agent" sentence
- [ ] Accessible names, keyboard navigation

## Definition of done (besides the common one)

- Playwright: About renders in PL and EN, the switch persists
- No hard-coded UI text outside the i18n files (lint rule)

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
