---
id: CA-26
title: CLI: coop doctor, and agent configs in coop connect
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
depends_on: [CA-14, CA-24]
blocked_by: []
files: [packages/cli/src/**]
estimate: 1d
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# CA-26 — CLI: coop doctor, and agent configs in coop connect

Plan: [00-main-plan.md](../00-main-plan.md) §6, §8, §9.1 (step 5). Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

The adapters of CA-14 (`@cooperationai/adapters`) reach the owner: `coop doctor` shows what each agent tool expects and what it found, and `coop connect` writes the MCP entries and the Antigravity rules copy for the detected tools. Split from CA-14 because `packages/cli/src/**` is being rewritten by CA-24.

## Scope

- [ ] `coop doctor [--project <folder>] [--json]` prints `formatDoctor(doctor(root))` (and the report as JSON); read only
- [ ] `coop connect` (main checkout) calls `writeAgentConfigs` for the detected adapters (`detectAdapters`), adds the created files to `.git/info/exclude` (`report.excludes`), and lists created / changed / skipped files in its report
- [ ] `coop connect --hook` also adds Claude Code's `SessionStart` hook (`.claude/settings.local.json`), off by default
- [ ] `coop worktree` writes the Antigravity rules copy with the absolute rules path (like the stubs)
- [ ] `coop board --mine <agent> --brief`: a few lines for the session hook (what waits for this agent, nothing else); the hook command switches to it

## Definition of done (besides the common one)

- Connect on a fixture with an owner's `.mcp.json` and `opencode.jsonc` (with comments): their entries stay, the JSONC is reported as skipped
- `coop doctor` on a connected fixture: every instruction file and MCP entry ✔

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
