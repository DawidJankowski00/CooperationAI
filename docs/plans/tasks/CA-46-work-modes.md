---
id: CA-46
title: Work modes: Safe, No tests, Turbo auto, Turbo, Turbo plus
area: Core, server, web app
kind: task
parent:
origin: owner
status: in_progress
assignee:
author: claude-code
author_family: claude
reviewer:
reviewer_family:
depends_on: [CA-45]
blocked_by: []
files: [packages/core/src/**, packages/server/src/**, packages/mcp/src/**, packages/cli/src/**, packages/web/**, docs/**]
estimate: 1.5d
branch: feat/work-modes
worktree: C:\dev\CooperationAI-wt\CA-46
round: 0
merged:
issue:
blocked_reason:
---

# CA-46 — Work modes: Safe, No tests, Turbo auto, Turbo, Turbo plus

Plan: [00-main-plan.md](../00-main-plan.md) §4.3, §9.3. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

The owner picks per project how strict the work is, on a new Settings page. `safe` (default) is exactly what there was.

| Mode | Tests | Review by another family | Merge |
|---|---|---|---|
| `safe` | yes | yes | owner |
| `no_tests` | not run | yes, by reading | owner |
| `turbo_auto` | the agent decides | no | owner |
| `turbo` | not run | no | owner |
| `turbo_plus` | not run | no | automatic, when a task is handed in |

## Scope

- [ ] Core: `workMode` in `.coop/config.json`, one table of what each mode means; without review "submit" ends in `done`, and the task file keeps the mode (`work_mode`)
- [ ] Merging runs the project's checks only in modes with tests
- [ ] Turbo plus: handing in merges the branch (never pushes); refused with uncommitted work; a conflict or an unclean main checkout merges nothing and leaves the task to the owner; one merge at a time per project
- [ ] Agents learn the mode: rules file, `coop_hello`, `coop_take_task`, `coop_submit_for_review`, `coop_take_review`, prompts in PL and EN
- [ ] CLI: `coop mode [<mode>]`
- [ ] Web: Settings page with the mode and what it switches off; the task page shows that a task had no review or no tests

## Definition of done (besides the common one)

- `safe` behaves as before in core, MCP, CLI and server
- Turbo plus proven with a real git repository, including the conflict, unclean and uncommitted cases

## Log (author)

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
