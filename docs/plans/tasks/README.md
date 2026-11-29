# CooperationAI — tasks

Tasks of the [main plan](../00-main-plan.md), one file each, written by one model family and reviewed by another. Until CooperationAI can run its own board (CA-21), the workflow below is done by hand, exactly as the app will later enforce it.

## Where the board lives

The live status of every task is in the task files of the **main checkout**: always edit `C:\dev\CooperationAI\docs\plans\tasks\CA-*.md` by that absolute path, never the copy inside a worktree. These edits stay uncommitted in the main checkout; the owner commits them together with each merge.

## Front matter

See [`_template.md`](_template.md) and main plan §4.1. `id` never changes; `merged` holds the sha of the merge into `main`.

## Statuses

`proposed` → `todo` → `in_progress` → `review` → `done` (or `repair` → `review`) → merged; `blocked` when the owner must decide. A task is **ready** when it is `todo`, every task in `depends_on` is merged and no question in `blocked_by` is open (main plan §16, a question is answered when an indented `Answer: …` line follows it).

## Taking a task (author)

1. Pick a ready task (or the one the owner named) whose `files` do not overlap a task in progress.
2. Set `status: in_progress`, `author` (your tool, e.g. `claude-code`), `author_family` (`claude` / `gemini` / `gpt` / …), `branch` (`<type>/<name>`, no task id), `worktree`.
3. Work on the branch in a worktree `C:\dev\CooperationAI-wt\CA-NN` (`git worktree add ..\CooperationAI-wt\CA-NN -b <branch> main`). Commit locally; never push.
4. Tick the scope items, fill the **Log** (what was done, decisions, sabotage proof for every fix and guard, check results), then `status: review`.

## Reviewing (another model family)

1. Only an agent whose model family differs from `author_family` reviews (Claude in Antigravity counts as `claude`).
2. Set `reviewer`, `reviewer_family`. Work in the task's worktree, `git diff main...HEAD`, run the checks, repeat at least one sabotage and restore it. Do not change code.
3. Append `## Review round N (agent, family)` with findings tagged `[important]`, `[nit]` or `[question]`, each with `file:line` and a concrete failure scenario, and the check results.
4. Round 1: `repair` when an `important` finding is open, else `done`. **One repair round only**: round 2 checks just the answers; still open → `blocked` with `blocked_reason`.

## Repairing (author)

Answer under each finding: `→ fixed in <sha> (test …, sabotage …)` or `→ declined: <reason>`; run the checks; `round` + 1; `status: review`.

## Merging (owner)

The owner (or an agent the owner asked) merges `done` tasks in dependency order with `git merge --no-ff <branch>` after the checks pass on the merge result, fills `merged: <sha>` and removes the worktree.

## New tasks (from any chat)

Work found outside your task, or a feature the owner asks to plan, becomes new tasks — never extra work in the current one:

- copy `_template.md` to `CA-NN-short-name.md` with the next free number, `origin: agent:<your tool>`, `status: todo` (or `proposed` when the owner asked to approve);
- **size: 0.5–1.5 d**, one result that can be reviewed alone; bigger work is an epic (`kind: epic`, `CA-E<n>`) with subtasks that set `parent`;
- 3–7 sub-points as a checklist in *Scope*, plus `files`, `depends_on`, *Definition of done*;
- mention the new task in your Log and add it to the dependency graph in main plan §15.

## Common definition of done (every task)

- Tests at the right level; integration tests use real files in temporary folders and a real `git`, never the user's real data folders.
- Every fix and every new guard proven by sabotage, with the output in the Log.
- `pnpm check` green (lint, typecheck, test, build) — see `AGENTS.md`.
- UI texts in PL and EN, accessible names on new controls.
- A deviation from the plan updates the plan in the same task.
- Docs (README, `docs/guides/`) updated when users see the change.
