# 2. Dispatch, worktrees, review and merge

[Polska wersja](../pl/02-przydzielanie-i-review.md) · [All guides](README.md)

## Views in the web app (`coop serve --open`)

- **Cockpit** — the first page of a project: % completed, what waits for you, tasks in progress and the next five (**Show all** for the rest). Click a task to act on it in place: assign, start, copy the prompt, block, unblock, change the status, merge. In work modes other than Safe it also has **Run the checks now**: one run of the project's `checks` in the main checkout, with the output when they fail; merges wait meanwhile.
- **About** — project summary, stack, repository link, connected agents.
- **Progress** — overall % merged, agent cards (who is doing what, active/idle/stale), **Your move** (open questions, tasks to merge, blocked or proposed tasks), and the remaining queue.
- **Graph** — dependency graph coloured by state, critical path, epics, zoom/fit, click any task to open it.
- **Dispatch** — ready tasks, file-overlap warnings, prompts to copy, **Open in app**, **Start** for CLI agents, **Auto-dispatch**, inbox for agent-proposed tasks, and planning prompts.
- **Runs** — run history and metrics per agent and per task (duration, results, review rounds, tokens when reported).
- **Settings** — for this computer: the default folder for worktrees; for the project: work mode, its own worktree folder and the list of worktrees, run limit and permission flags, agents for auto-dispatch, approval of agents' tasks.

## Handing a task to an agent

1. Open **Dispatch** and pick a ready task (dependencies merged, no file overlap with tasks in progress).
2. Choose an agent and click:
   - **Copy prompt** — paste into any agent chat (works with every tool);
   - **Open in app** — opens the agent's desktop app directly when supported;
   - **Start** — runs a headless CLI agent in the task's worktree (offered for CLIs whose headless stdin command is confirmed by their docs: Claude Code, Gemini CLI, Codex).
3. Before writing code, create the task's isolated worktree:

   ```powershell
   coop worktree CA-07
   ```

   This creates `<repo>-wt\CA-07` on a new `<type>/<name>` branch with agent stubs, MCP configs and skills excluded from git. Agents work only in the task worktree and commit locally.

   To keep worktrees elsewhere (for example on another drive), set **Settings → This computer → Default folder for worktrees**: every project then gets `<folder>\<repo>-wt` there. A project can have its own folder instead (**This project → Worktrees**). Both are kept for this computer only. Changing the default moves nothing; to move existing worktrees, save the location on the project's settings. "Also move the worktrees of open tasks" moves the existing ones with their uncommitted changes; `node_modules` is not moved, so install the dependencies again there.

   The **Worktrees** panel also removes worktrees one by one or all unused ones (merged tasks and leftover folders). A worktree with uncommitted changes, an open task or a running agent is kept, and branches are never deleted.

## Work modes: how strict the work is

On **Settings → Work mode** (or `coop mode turbo`) you choose, per project:

| Mode | Tests | Review by another family | Merge |
|------|-------|--------------------------|-------|
| **Safe** (default) | agents run them | yes | you; runs the checks |
| **No tests** | written, not run | yes, by reading | you; no checks |
| **Turbo auto** | the agent decides | no | you; runs the checks |
| **Turbo** | written, not run | no | you; no checks |
| **Turbo plus** | written, not run | no | by itself, when the agent hands the task in; no checks |

- A change applies at once, also to agents already connected. A task that already waits for a review still gets it.
- Turbo plus merges into the branch your main checkout is on and never pushes. Uncommitted work is refused at hand-in. With a conflict, or while you have uncommitted changes in the main checkout, nothing is merged: the task stays `done` for you, with the reason in its history.
- The task page shows the mode a task was handed in under ("not reviewed", "tests not run").
- Run `coop connect` once in projects connected before this version, so agents get the new rules.

## The cross-family review rule

- Every task goes through `todo → in_progress → review → done` (with at most one `repair` round before `blocked` for an owner decision).
- **An agent may never review a task written by its own model family** (`claude`, `gemini`, `gpt`, …), regardless of which editor or CLI it runs in.
- Both the MCP server (`coop mcp`), CLI (`coop review`), and web page enforce this rule.

## Merging from the page

Only the owner merges tasks into `main` (in Turbo plus a handed-in task merges by itself). When a task reaches `done`:
1. Open the task in the **Cockpit** (or its own page).
2. Click **Merge**.
3. CooperationAI runs the project's `checks` (not in No tests, Turbo and Turbo plus) (from `.coop/config.json`, default `pnpm check`), merges with `--no-ff`, records the commit SHA in `merged:`, removes the task worktree, and closes any linked GitHub issue. If any check fails, the merge is blocked and the output is shown.

## Auto-dispatch (off by default)

On **Dispatch → Auto-dispatch**, you turn auto-dispatch on and off (Pause / Resume); the agents it may start are chosen on **Settings**. When on, it starts reviews first (strictly cross-family), then repairs (to the original author), then ready tasks by step without file overlaps — never exceeding `runs.maxParallel` and never merging automatically.

## Windows toast notifications and quiet hours

In `.coop/config.json`, you can enable Windows desktop notifications while `coop serve` runs:

```json
{
  "notifications": {
    "toast": true,
    "quietHours": { "start": "22:00", "end": "07:00" }
  }
}
```

Toasts are off by default (`toast: false`), only run on Windows, and stay silent during `quietHours` (24-hour `HH:MM`, may wrap midnight) until quiet hours end.
