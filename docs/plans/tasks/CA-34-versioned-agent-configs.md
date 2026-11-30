---
id: CA-34
title: Versioned agent configs stay clean (connect, worktree, merge)
area: CLI and connect
kind: task
parent:
origin: agent:claude-code
status: todo
assignee:
author:
author_family:
reviewer:
reviewer_family:
depends_on: [CA-29]
blocked_by: []
files: [packages/adapters/src/write.ts, packages/cli/src/connect/**, packages/cli/src/worktree/**, packages/core/src/merge/**]
estimate: 1d
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# CA-34 — Versioned agent configs stay clean (connect, worktree, merge)

Plan: [00-main-plan.md](../00-main-plan.md) §9.1, §9.3. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

When a project versions its own agent config (`.mcp.json`, `.codex/config.toml`, `opencode.json`, …), CooperationAI does not leave it modified in git. Today `coop connect` and `coop worktree` add the `cooperationai` entry in place, so the main checkout and every worktree show ` M .mcp.json`. An agent may then commit the local entry into the project, and Merge on the page (CA-20) refuses with "uncommitted changes (.mcp.json)". Found in the review of CA-29.

## Scope

- [ ] Decide and document one behaviour for a config the repository tracks. Options:
  - leave it alone and report the line to add by hand;
  - mark it `git update-index --skip-worktree` after adding the entry;
  - put the entry in the tool's user-level config instead (`coop setup --mcp`, CA-15).
- [ ] `coop connect` and `coop worktree` follow it; untracked configs keep today's behaviour (created and excluded)
- [ ] Merge from the page is not blocked by CooperationAI's own change to such a file
- [ ] The connect / worktree reports say what was done with each tracked config

## Definition of done (besides the common one)

- Test: a repository tracking `.mcp.json` with the owner's server → after `coop connect` and `coop worktree`, `git status --short` is empty in both, the owner's server is unchanged, and Merge from the page is not refused because of it
- Sabotage of the chosen guard → the test fails

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
