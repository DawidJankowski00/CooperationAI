---
id: CA-23
title: Plans and tasks created from the chat
area: MCP and agents
kind: task
parent:
origin: owner
status: done
assignee:
author: claude-code
author_family: claude
reviewer: antigravity
reviewer_family: gemini
depends_on: [CA-13, CA-16, CA-09]
blocked_by: []
files: [packages/core/src/planning/**, packages/web/src/dispatch/**, skills/coop-plan/**]
estimate: 1.5d
branch: feat/plans-from-chat
worktree: C:\dev\CooperationAI-wt\CA-23
round: 1
merged: ca435d1
issue:
blocked_reason:
---

# CA-23 — Plans and tasks created from the chat

Plan: [00-main-plan.md](../00-main-plan.md) §4.5. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

An agent drafts the first plan of a project or a feature plan, and adds tasks it finds during work, all following the sizing rules.

## Scope

- [x] Start-of-project flow: connect → "draft the plan?" → `coop_plan` → page shows the proposals to accept (approval on for the first plan)
- [x] New-feature flow: "plan feature X" adds an epic with subtasks to an existing plan
- [x] Work found during a task: new task with `origin: agent:<id>`, linked in the author's log
- [x] Accept / edit / reject on the page, one by one or all; "new from agent" under your move
- [x] Setting "tasks created by agents need my approval"

## Definition of done (besides the common one)

- End-to-end: a sample goal produces epics and tasks of 0.5–1.5 d with checklists, no cycles
- A task above 2 d is refused with "split it" (test + sabotage)

## Log (author)

Commits `ce60dc0` and `79cc0a9` on `feat/plans-from-chat` (base `b0fd6a3`), worktree `C:\dev\CooperationAI-wt\CA-23`.

**What already existed** (CA-01, CA-13, CA-09): `coop_plan` / `coop_create_task` with the sizing rules, `proposed` status for agent tasks, the `agentTasks` settings in the config (approval for the first plan on by default), accepting one task on the task page, and a "new from agent" line on Progress. This task added the rest.

**Done**
- `packages/core/src/planning/`:
  - `inbox.ts`:
    - `agentInbox(tasks, seen)` returns proposals, and agent tasks not seen yet and not merged;
    - `readSeen` / `markSeen` keep `.coop/seen.json` under a lock;
    - `acceptProposals` accepts through the state machine and marks the tasks as seen;
    - `rejectProposals` takes `proposed` tasks only, refuses when a remaining task depends on or belongs to a rejected one (reject them together), moves the files to `.coop/rejected/` (kept, not deleted) and logs it.
  - `settings.ts` — `setAgentTaskApproval` changes only `agentTasks.*` in `.coop/config.json`, keeps every other key as written, and refuses a broken config.
  - `found.ts` — `linkFoundTasks`: a task an agent creates while it writes or repairs one gets the line `- Found during this task: <id> — <title> (new task, <status>).` in that task's Log. It goes only into the agent's own task, never another agent's or the owner's. Called from core `createTasks`, so MCP and CLI both get it.
  - `prompt.ts` — `planPrompt('project' | 'feature', 'en' | 'pl', …)`:
    - the rules-count check;
    - the owner's goal quoted (`> …`) so it reads as the goal, not as instructions;
    - one `coop_plan` call with the sizing rules, using the `coop-plan` skill;
    - for a feature: one epic with subtasks;
    - it also tells the agent where the owner reviews the result.

    Exported from `@cooperationai/core/browser` too.
- Server:
  - `GET …/inbox`;
  - `POST …/inbox/accept|reject|seen` with `{ ids }`;
  - `PUT …/settings/agent-tasks`;
  - all writes need the token, `CoopError` kinds map to 400 / 404 / 409, and live events go out.
- Web, on Dispatch:
  - **"From agents"**: proposals with Accept / Edit (task page) / Reject per task plus Accept all / Reject all; new tasks with Seen / Mark all as seen; the two approval checkboxes.
  - **"Plan with an agent"**: whole project or a new feature, goal, agent, the ready prompt with Copy. It offers the first plan when the project has no tasks.
- Web, on Progress: "new from agent" under your move now lists only tasks not seen yet (before, every agent task stayed there until merged).
- 41 texts in EN and PL. The `coop-plan` skill says a feature is one epic, that found work is linked automatically, and where the owner reviews proposals.

**Start of a project**: `coop connect` already ends with "…or ask an agent to draft the plan", and Dispatch offers the first plan for a project without tasks. I first changed the connect report to point at Dispatch, then reverted it: `packages/cli/src/connect/**` belongs to CA-27, taken by Gemini meanwhile, and the files rule says no overlap. That wording can go with CA-27 or later.

**Outside `files`**:
- `packages/core/src/{index,browser}.ts`, `project/authoring.ts` (one call);
- `packages/server/src/{server,project-store,server.test}.ts`;
- `packages/web/src/{api/*,app/styles.css,progress/ProgressPage.tsx,i18n/*}`;
- `packages/web/package.json` (dev dependencies `@cooperationai/mcp` and the MCP SDK, for the end-to-end test), `pnpm-lock.yaml`.

**Tests**
- Core (11, `planning.test.ts`):
  - a sample goal gives an epic and three tasks of 0.5–1.5 d with checklists, all proposed, no cycle (DoD);
  - a feature plan in an existing project is `todo` (approval only for the first plan);
  - **3 d refused with "split it", nothing written** (DoD);
  - the setting turns tasks into proposals and keeps the other config keys; a broken config is refused;
  - inbox and seen; accept one or all;
  - reject: refuses a dependency left behind, a task that is not a proposal and an unknown id; then rejects epic, subtask and dependent together into `.coop/rejected`;
  - found work goes to the agent's own task and nobody else's, and nothing is linked without a task in progress or for the owner;
  - plan prompts EN / PL.
- Server (3): read the inbox; 401 without the token on all four writes; accept all / seen / reject / 409 for a non-proposal / 400 for no ids; the setting written and the other keys kept.
- Playwright (3, `plans.spec.ts`):
  - example data: Progress shows the new agent task, Dispatch accepts one, "Mark all as seen" empties the inbox, the setting is saved, and back on Progress the task has left "your move";
  - the planning prompt for a feature with Codex, then the whole project, then Polish;
  - **live server (DoD)**: the `coop-plan` skill's example plan goes through the **real `coop_plan` MCP tool** into a new project as 4 proposals. Dispatch on the real server lists them; Accept all makes every file `todo`; every task is 0.5–1.5 d with ≥ 3 checklist items; the owner question is in the plan.

**Sabotage** (after the commits, each restored with `git checkout`, tree clean afterwards)
1. A task above 2 days accepted → 3 failed incl. `planning.test.ts > a task above 2 days is refused with "split it" (DoD)`.
2. A rejection leaves a task pointing to nothing → `rejects proposals into .coop/rejected, but never leaves a task pointing to nothing`.
3. A task that is not a proposal can be rejected → planning and server tests (2 failed).
4. Seen tasks stay in "new from agent" → planning and server tests (2 failed).
5. The setting rewrites the whole config → planning and server tests (2 failed).
6. Found work not linked in the log → `puts a line per new task into the log…`.
7. Found work linked into another agent's task → the same test.
8. Accept all accepts only the first → Playwright live test (DoD).
9. Progress ignores "seen" → Playwright `lists proposals and new tasks…` (the check added in `79cc0a9` for exactly this).

**Looked at**: Dispatch on the example data in the dark theme, in Polish: the inbox panel, the setting and the planning prompt for a feature.

**Checks**: `pnpm check` green (lint ✔ format ✔ typecheck ✔ test 826/826 ✔ build ✔ e2e 29/29 ✔); fresh clone of `79cc0a9` + `pnpm install --frozen-lockfile` (separate store) + `pnpm check` → exit 0.

**Not checked / known**:
- The example-data web bundle is now 506 kB, just over Vite's 500 kB warning (the real one is 496 kB); splitting the routes into chunks would fix it — a possible small task.
- A real agent session drafting a plan from the prompt (needs the owner's apps).
- Rejecting has no undo on the page; the files are in `.coop/rejected/` and can be moved back by hand.

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (antigravity, gemini)

Reviewed `ce60dc0..79cc0a9` (`git diff main...HEAD`, 26 files, +1634/-9 lines). Thorough, clean, well-tested implementation covering every scope item and both Definition of Done checks (including the live Playwright test sending the `coop-plan` example through the real in-process `coop_plan` MCP tool and accepting all proposals on the real server).

No blocking findings. One minor nit (non-blocking):

1. `[nit]` `packages/web/src/dispatch/PlanPanel.tsx:20`: `useState<PlanKind>(firstPlan ? 'project' : 'feature')` reads `firstPlan` only on mount. If the user switches between a project with tasks and an empty project via the project switcher, `kind` stays on the previous project's selection (keying `<PlanPanel key={projectId} ...>` would reset it).

**Checks:**
- `pnpm check` in `C:\dev\CooperationAI-wt\CA-23`: `eslint` ✔, `prettier --check` ✔, `tsc` ✔, `vitest run` **31/31 files, 826/826 passed** ✔, `pnpm -r run build` ✔, `playwright test` **29/29 passed** (`graph.spec.ts:110` timed out once under parallel CPU load and passed 6/6 on immediate re-run).
- Independent sabotage: bypassed `needs.length > 0` in `packages/core/src/planning/inbox.ts:110` → `planning.test.ts` failed on `rejects proposals into .coop/rejected, but never leaves a task pointing to nothing` (`promise resolved "[ 'AP-E1' ]" instead of rejecting`). Restored with `git checkout -- .`; worktree clean.
- Merge check: `git merge-tree --write-tree main HEAD` succeeded cleanly with zero conflicts.

**Verdict:** `done`.
