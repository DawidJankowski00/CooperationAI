# 2. Dispatch, worktrees, review and merge

[Polska wersja](../pl/02-przydzielanie-i-review.md) · [All guides](README.md)

## Views in the web app (`coop serve --open`)

- **About** — project summary, stack, repository link, connected agents.
- **Progress** — overall % merged, agent cards (who is doing what, active/idle/stale), **Your move** (open questions, tasks to merge, blocked or proposed tasks), and the remaining queue.
- **Graph** — dependency graph coloured by state, critical path, epics, zoom/fit, click any task to open it.
- **Dispatch** — ready tasks, file-overlap warnings, prompts to copy, **Open in app**, **Start** for CLI agents, **Auto-dispatch**, inbox for agent-proposed tasks, and planning prompts.
- **Runs** — run history and metrics per agent and per task (duration, results, review rounds, tokens when reported).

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

   To keep worktrees elsewhere (for example on another drive), set the folder on **Dispatch → Worktrees**; it is kept for this computer only. "Also move the worktrees of open tasks" moves the existing ones with their uncommitted changes; `node_modules` is not moved, so install the dependencies again there.

   The same panel removes worktrees one by one or all unused ones (merged tasks and leftover folders). A worktree with uncommitted changes, an open task or a running agent is kept, and branches are never deleted.

## The cross-family review rule

- Every task goes through `todo → in_progress → review → done` (with at most one `repair` round before `blocked` for an owner decision).
- **An agent may never review a task written by its own model family** (`claude`, `gemini`, `gpt`, …), regardless of which editor or CLI it runs in.
- Both the MCP server (`coop mcp`), CLI (`coop review`), and web page enforce this rule.

## Merging from the page

Only the owner merges tasks into `main`. When a task reaches `done`:
1. Open the task page (or **Progress → Your move**).
2. Click **Merge**.
3. CooperationAI runs the project's `checks` (from `.coop/config.json`, default `pnpm check`), merges with `--no-ff`, records the commit SHA in `merged:`, removes the task worktree, and closes any linked GitHub issue. If any check fails, the merge is blocked and the output is shown.

## Auto-dispatch (off by default)

On **Dispatch → Auto-dispatch**, you can select allowed agents and turn auto-dispatch on/off (Pause / Resume). When on, it starts reviews first (strictly cross-family), then repairs (to the original author), then ready tasks by step without file overlaps — never exceeding `runs.maxParallel` and never merging automatically.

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
