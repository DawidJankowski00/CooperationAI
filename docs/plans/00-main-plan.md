# CooperationAI — main plan

Status: draft 1 (2026-11-29). Owner: the repository owner. Tasks: [tasks/](tasks/README.md).

## 1. What we are building

CooperationAI is a **local web app and command line tool** that lets several AI coding agents work on one project together, the way the JustMakeAwsomeCv local edition was built: a plan split into tasks with dependencies, each task written by one model family and reviewed by another, and a progress page that shows where everything stands.

It works with any agent that can read files, run a command or use an MCP server: Claude Code (CLI and desktop), Antigravity (IDE, app and CLI), Gemini CLI, Codex (CLI and app), OpenCode, and others added through adapters.

The promise, in one paragraph: *in any new or existing repository, one sentence in an agent chat ("Connect CooperationAI to this project") or one command (`npx cooperationai connect`) sets the project up — task folder, rules for every agent, instruction files, skills, MCP — and from then on a page on `http://127.0.0.1` shows the project, the progress to 100 %, who is doing what, what can start next, and lets the owner hand tasks to agents. No cloud, no account; GitHub only for issues.*

### 1.1 Goals

1. **About page** — basic information about the connected project: name, description, repository, stack, connected agents, rules, how to connect another agent.
2. **Progress page** — a progress bar to 100 % (by estimated days of accepted work), the remaining tasks with their dependencies (task 3 can start only after task 1 is merged), a queue in steps, a dependency graph, progress by area.
3. **Who is doing what** — above the tasks: *claude-code is writing CA-02, antigravity (gemini) is reviewing CA-03, codex is free*.
4. **Dispatch** — the owner assigns tasks to agents from the page; the page checks dependencies, file overlaps and the review rule, and gives a ready prompt for the agent (phase 2: it starts CLI agents itself).
5. **Cross review** — a finished task is labelled *to review*, and only an agent of **another model family** may review it (Claude Code may not review its own work, nor may Claude running inside Antigravity; Gemini in Antigravity may).
6. **Connect to any project** — by one sentence in an agent chat (a link to a repository, a path or "this project") or by hand (command or the page).
7. **Instruction files for every agent** — creates what is missing (`CLAUDE.md`, `GEMINI.md`, `AGENTS.md`, …) that point to one main rules file.
8. **Skills** — installs CooperationAI's own skills, searches the internet for skills that fit the project's stack, installs those from trusted sources automatically and proposes the others; an agent that detects a need can ask for a new skill.
9. **GitHub issues** — imports issues (with a chosen label) as tasks and, after the task is merged, comments on and closes the issue.
10. **Tasks created from the chat** — an agent creates tasks itself: a whole first plan when a project starts, or new tasks when it finds the need for a feature or a fix during work. Tasks are small by default; bigger work becomes an *epic* split into subtasks, and every task lists its sub-points as a checklist (§4.5).
11. **Rules loaded automatically** — every agent reads the CooperationAI rules (workflow, review rule, how to create and size tasks) when a session starts, without the owner pasting anything (§9.3).

### 1.2 Non-goals (for now)

- No cloud service, no accounts, no multi-user server. One owner, one machine.
- Not a replacement for the agents: CooperationAI coordinates, it does not call model APIs itself.
- No pushing, no pull requests and no merging by agents unless the owner turns it on (merging is an owner action on the page).

### 1.3 Decisions already taken (owner, 2026-11-29)

| # | Decision | Choice |
|---|----------|--------|
| D1 | Technology | Node.js + TypeScript, pnpm monorepo, one npm package with the `coop` command |
| D2 | Dispatch | In phases: phase 1 assigns and gives a prompt, agents work through MCP or files; phase 2 starts CLI agents from the page |
| D3 | "Same model" for the review rule | The **model family** (claude / gemini / gpt / other), not the tool |
| D4 | State in a connected project | `.coop/` folder in the repository, excluded from git (`.git/info/exclude`, shared by worktrees) |
| D5 | This repository | `CooperationAI` on GitHub, private |
| D6 | GitHub issues | Import as tasks + comment and close after the task is merged |
| D7 | Skills from the internet | Installed automatically from trusted sources; other sources only proposed |
| D8 | Language | UI in Polish and English (switch); code, tasks and docs in English |

## 2. How it works — overview

```
 owner ──► browser: http://127.0.0.1:4747  (Cockpit · About · Progress · Graph · Dispatch · Issues · Skills · Settings)
                  │  REST + server-sent events
                  ▼
            coop serve  (one local process, all connected projects)
                  │ reads/writes, watches
                  ▼
   <repo>/.coop/   config.json · AGENTS.md (rules) · plan.md · tasks/*.md · skills.lock.json · events.jsonl · runs/
                  ▲                         ▲                              ▲
   coop mcp (stdio) ◄── Claude Code, Gemini CLI, Codex, OpenCode, Antigravity (MCP tools: take, submit, review…)
   coop CLI         ◄── any agent without MCP (coop take CA-02 --as claude-code)
   files            ◄── an agent may also edit a task file by hand; the watcher picks it up
```

- **Files are the source of truth.** Every task is one Markdown file with YAML front matter (like `LE-*.md` in JustMakeAwsomeCv). The server, the CLI and the MCP server all go through one core library that validates every change, so an agent editing a file by hand cannot put the project into an impossible state unnoticed (the board shows the file as invalid).
- **The page works offline from the files**: `coop progress` also writes `.coop/PROGRESS.md` and `.coop/PROGRESS.html` (self-refreshing, like today's page), so the progress can be read without the server running.
- **One server, many projects.** Connected projects are listed in a registry in `%APPDATA%\CooperationAI\projects.json` (`~/.config/cooperationai` elsewhere); the page has a project switcher.

## 3. Packages (pnpm monorepo)

| Package | Content |
|---------|---------|
| `packages/core` | Task file format (parse/write that keeps the body untouched), schemas (zod), state machine and who may do each transition, dependency graph (READY, cycles, steps, file overlaps), progress maths, config and registry, event log, file locks and atomic writes, prompt templates |
| `packages/server` | Fastify on `127.0.0.1` only, REST API, server-sent events from a file watcher, serves the built web app |
| `packages/web` | Vite + React + TypeScript, i18n PL/EN, light/dark theme, the views of §5 |
| `packages/mcp` | MCP server over stdio (`coop mcp`) with the tools of §7 |
| `packages/adapters` | One adapter per agent tool (§8): detection, model family, instruction files, skills folders, MCP config, prompt flavour, headless command (phase 2) |
| `packages/cli` | The `coop` command (§6) and the published npm package `cooperationai` that bundles everything |
| `skills/` | CooperationAI's own skills (`SKILL.md` folders), installed into projects |

Checks for every change: `pnpm lint`, `pnpm typecheck`, `pnpm test` (vitest; integration tests use real files in temporary folders and a real `git`), `pnpm build`; web views also have Playwright tests.

## 4. Tasks, statuses and rules

### 4.1 Task file

`.coop/tasks/CA-07-progress-view.md` (the prefix comes from the project config; CooperationAI's own tasks use `CA`):

```yaml
---
id: CA-07                 # never changes
title: Progress view
area: Web app
kind: task                # task | epic (an epic is never taken; it groups subtasks)
parent:                   # the epic this task belongs to, e.g. CA-E2
origin: owner             # owner | agent:<agent id> | issue:<n> — who created it
status: todo              # proposed | todo | in_progress | review | repair | done | blocked
assignee:                 # agent the owner reserved the task for (from Dispatch), optional
author:                   # agent id that took it, e.g. claude-code
author_family:            # claude | gemini | gpt | other — set when taken
reviewer:                 # agent id, set when the review is taken
reviewer_family:          # must differ from author_family
depends_on: [CA-05, CA-06]
blocked_by: []            # owner questions (Q1…) that must be answered first
files: [packages/web/src/progress/**]
estimate: 1.5d
branch:
worktree:
round: 0
merged:                   # sha of the merge into main
issue:                    # GitHub issue number when imported
blocked_reason:
---
# CA-07 — Progress view
## Goal / Scope / Definition of done / Log (author) / Review round N (reviewer)
```

### 4.2 Statuses as the page shows them

| Status | Label on the page | Who moves it on |
|--------|-------------------|-----------------|
| `proposed` | proposed by *agent* — to accept | owner accepts (→ `todo`), edits or rejects (only when Settings require approval, §4.5) |
| `todo`, dependencies open | waiting for CA-xx | — |
| `todo`, all merged, no open question | **ready** | owner assigns, or a free agent takes it |
| `in_progress` | being written by *agent* | author → `review` |
| `review` | **to review — by another model** (not *family*) | reviewer → `done` or `repair` |
| `repair` | being fixed by *agent* | author → `review` (round + 1) |
| `done` | accepted, to merge | owner merges → `merged` |
| `blocked` | blocked: *reason* | owner decides |
| `merged` (sha set) | merged | — |

### 4.3 Rules the core enforces (server, CLI and MCP all refuse otherwise)

1. A task can be taken only when it is READY and, if `assignee` is set, only by that agent.
2. One agent works on one task at a time (writing or reviewing); its claim has a lease renewed by its MCP calls, and a claim without a sign of life for 30 minutes shows as *stale* (the owner can release it).
3. Two tasks whose `files` overlap are not in progress at the same time (warning on the page, refusal in `take` unless the owner overrides).
4. **The reviewer's model family differs from the author's.** The family comes from the agent's declaration at `hello` (Antigravity and OpenCode can run several model families, so the session says which one it runs); the adapter supplies the default.
5. One repair round only (as in JustMakeAwsomeCv): round 2 checks only the answers to round 1; anything still open makes the task `blocked` and the owner decides.
6. Only the owner merges (button on the page, or an agent the owner told to); choosing the mode Turbo plus is the owner's standing decision to merge what is handed in (rule 8).
7. Every status change is appended to `.coop/events.jsonl` (who, when, from, to) — the page's history and the source of "who is doing what".
8. The owner can relax rules 4–6 per project with a **work mode** (`workMode`, CA-46): `safe` (default, all rules), `no_tests` (tests not run), `turbo_auto` (no review, the agent decides about tests), `turbo` (no review, no tests), `turbo_plus` (as `turbo`, and a task merges when it is handed in; never pushed). The task keeps the mode in `work_mode`. A review that does take place always follows rule 4.

### 4.4 Progress maths

Progress = estimated days of merged tasks ÷ estimated days of all tasks (tasks without an estimate count as 1 d and are flagged; epics count only through their subtasks; `proposed` tasks are not counted until accepted). The queue groups tasks in **steps**: step N holds the tasks whose dependencies are all in earlier steps; tasks of one step can run at the same time, one per agent, if their files do not overlap. Inside a task, the checklist of sub-points (`- [ ]` / `- [x]` in *Scope*) shows as *3/5* on its card.

### 4.5 Tasks created by agents

Agents create tasks from the chat in two situations, both through `coop_create_task` / `coop_plan` (MCP) or `coop task new` (CLI), never by inventing a file layout:

1. **Start of a project** (or "plan feature X"): the agent reads the repository, the README and the owner's goal, then drafts the whole plan — epics, tasks, dependencies, files, estimates, owner questions — in one call to `coop_plan`, which validates it as a whole (ids, no cycles, every dependency exists) before writing anything.
2. **During work**: a need found outside the current task (a missing feature, a bug, a clean-up) becomes a new task with `origin: agent:<id>`, mentioned in the author's log. The agent does not do that work inside its current task.

Sizing rules (in `.coop/AGENTS.md` and the `coop-plan` skill, checked by the core):

- **A task is 0.5–1.5 days of work** and has one clear result that can be reviewed on its own; anything above **2 d** is refused with "split it".
- Bigger work becomes an **epic** (`kind: epic`, id `CA-E<n>`) whose subtasks carry `parent:`; the epic shows its own progress bar on the page and is done when all its subtasks are merged.
- Every task lists its **sub-points** as a checklist in *Scope* (3–7 items); the author ticks them in the log as they are done, and the reviewer checks each one.
- A task names its `files` (so overlaps are visible), its `depends_on`, its *Definition of done* and how it is checked; a task without them is refused.
- Prefer several independent small tasks over one long chain: the plan should leave work for two agents of different families at the same time.

Owner control: the setting *"tasks created by agents need my approval"* (off by default; on by default for the first plan of a project) makes them `proposed` until the owner accepts them on the page (one by one or all). Either way, new agent-created tasks appear under *your move* as *new from agent* until the owner has seen them.

## 5. Web app — views

0. **Cockpit** (`/p/<id>`, the first page, CA-48) — % completed, what waits for the owner, tasks in progress and the next five; a task opens in place with every action its status allows; "run the checks now" in work modes without tests.
1. **About** — project name and description (from `.coop/plan.md` and the README), repository link and default branch, detected stack, connected agents with their families and how each connects (MCP or files), the rules in short, "Connect another agent" with the sentence to paste.
2. **Progress** (the main view, like today's `PROGRESS.html`, but live):
   - top: **who is doing what** — one card per agent: *writing CA-02 · 40 min*, *reviewing CA-03*, *free — can take a ready task*, *stale*;
   - the big progress bar (days and %), counts by status;
   - **your move** — open owner questions, accepted tasks to merge, blocked tasks, invalid task files;
   - the queue step by step, each task with its status chip, dependencies ("waits for CA-01, CA-04"), estimate and agent;
   - progress by area; notes.
3. **Graph** — the dependency graph (layered left to right, coloured by status, the critical path highlighted); click a task to open it.
4. **Task** — front matter, rendered body, log and review rounds, history from the event log; actions allowed by the rules: assign to agent, change the reserved reviewer family, copy prompt, release a stale claim, mark blocked, merge.
5. **Dispatch** — the ready tasks and the free agents side by side; the owner picks pairs, the page shows what each choice breaks (overlapping files, family rule) and gives one prompt per agent to paste (desktop apps) — phase 2 adds *Start* for CLI agents.
6. **Issues** — open issues with the import label, *import* / *import all*, link between task and issue.
7. **Skills** — skills installed per agent tool, where they came from (own, trusted source and pinned version, proposal), proposals waiting for a click, requests from agents.
8. **Settings** — this computer: default folder for worktrees, running and newest version (npm is asked at most once a day, can be turned off), projects to connect again, stopping the server; this project: its own worktree folder, worktrees to remove, run limit and permission flags, auto-dispatch agents, approval of agents' tasks, work mode (§4.3 rule 8), project (prefix, tasks folder, areas, checks to run before merge), agents, review policy, trusted skill sources, GitHub issue options, language and theme.

Live updates come from server-sent events: an agent changing a task file shows on the page within a second.

## 6. Command line (`coop`)

| Command | What it does |
|---------|--------------|
| `coop setup` | Once per machine: installs the global *connect* skill and (optionally) the global MCP entry for every detected agent tool, so the one-sentence connect works everywhere (§9.2) |
| `coop connect [path \| git URL]` | Connects a project (§9) — clones first when given a URL |
| `coop serve [--open]` | Starts the local server and opens the page |
| `coop app [--no-open]` | Opens the app in its own window; starts the server in the background when none runs |
| `coop shortcut [--remove]` | A Windows desktop shortcut for `coop app` |
| `coop board [--mine <agent>]` | The board in the terminal (like `board.ps1`) |
| `coop progress` | Writes `.coop/PROGRESS.md` and `.coop/PROGRESS.html` |
| `coop take / submit / review / repair / ask` | The workflow for agents without MCP |
| `coop worktree <id>` | Creates the task worktree `../<repo>-wt/<id>` (or in the folder chosen for the project, else the default of the computer) on a new branch, with stubs that point to the main checkout's `.coop/` |
| `coop task new` | A new task from the template with the next free number |
| `coop issues import` | Imports labelled GitHub issues |
| `coop skills scan / add / update` | Stack scan and skill search, install, update with a diff |
| `coop mcp` | The MCP server over stdio (what the agents' MCP configs start) |

## 7. MCP server (`coop mcp`)

Tools (all go through the core rules of §4.3, all return short text plus structured data):

- `coop_hello(tool, family, model?)` → the agent's identity for this session and what waits for it;
- `coop_board(mine?)`, `coop_get_task(id)`;
- `coop_take_task(id)` → claims, fills the author fields, creates the worktree on request, returns the prompt for the author role;
- `coop_submit_for_review(id, log)`;
- `coop_take_review(id)` (refused for the author's family), `coop_add_review(id, findings, verdict)`;
- `coop_repair_done(id, answers)`;
- `coop_plan(epics, tasks, questions)` — a whole plan or a feature plan at once, validated as a whole (§4.5);
- `coop_create_task(title, goal, scope_items, depends_on, files, estimate, parent?)` — one task, e.g. work found outside the current task; refused when it breaks the sizing rules;
- `coop_accept_task(id)` — only the owner's page uses it (agents get a refusal);
- `coop_ask_owner(question)` — adds an owner question; tasks can be `blocked_by` it;
- `coop_request_skill(need, reason)` — the skill search of §10.3;
- `coop_note(text)` — a line in the progress notes.

Text that comes from issues or other people's files is returned in fields marked as untrusted content (data, never instructions).

## 8. Agent adapters

Each adapter knows, for its tool: how to detect it (command on `PATH`, app folder), the default model family, which instruction file it reads, where project and user skills go, where and in what format its MCP servers are configured, how a prompt is best phrased, and (phase 2) its non-interactive command.

| Tool | Default family | Reads | Project skills | MCP config (project) | Headless (phase 2) |
|------|----------------|-------|----------------|----------------------|--------------------|
| Claude Code (CLI, desktop) | claude | `CLAUDE.md` (supports `@file` imports) | `.claude/skills/` | `.mcp.json` (`mcpServers`; the owner approves it once) | `claude -p` |
| Gemini CLI (replaced by the Antigravity CLI on 2026-06-18) | gemini | `GEMINI.md` (supports `@file` imports) | `.gemini/skills/` (also `.agents/skills/`) | `.gemini/settings.json` (`mcpServers`) | `gemini -p` |
| Antigravity (IDE, app, CLI `agy`) | gemini or claude — declared per session | `AGENTS.md`, `GEMINI.md`, `.agents/rules/*.md` (frontmatter `trigger` required) | `.agents/skills/` | `.agents/mcp_config.json` (`mcpServers`); user: `~/.gemini/config/mcp_config.json` | `agy` (to check in phase 2) |
| Codex (CLI, app) | gpt | `AGENTS.md` | `.agents/skills/` | `.codex/config.toml` (`[mcp_servers.<name>]`; trusted projects only) | `codex exec` |
| OpenCode (CLI, desktop) | declared per session | `AGENTS.md` (falls back to `CLAUDE.md`) | `.opencode/skills/` (also `.claude/skills/`, `.agents/skills/`) | `opencode.json` (`mcp.servers.<name>`, `type: local`) | `opencode run` |

Paths checked against each tool's official documentation in CA-14 (2026-11-29; links in `packages/adapters/src/adapters.ts`). They move often, so `coop doctor` shows what each adapter expects. Adding a tool means adding an adapter, nothing else.

## 9. Connecting a project

### 9.1 What `coop connect` does

1. Finds the git root (or clones the URL into a folder the owner confirms; a folder without git gets `git init` after asking).
2. Creates `.coop/` (config, `AGENTS.md` rules, `plan.md` skeleton with the project description, empty `tasks/`, `_template.md`) and adds `.coop/` and the CooperationAI stubs to `.git/info/exclude` — never to `.gitignore`, which is versioned.
3. Registers the project in the machine registry.
4. Detects the stack (package files, project files, Dockerfiles, CI) and the installed agent tools.
5. Writes the instruction files (§9.3) and the MCP entries for the detected tools.
6. Installs the CooperationAI skills and runs the skill search (§10).
7. Optionally imports issues (§11) and drafts a first plan with tasks — the connecting agent is asked to split the work into tasks with `coop_create_task`, the owner reviews them on the page.
8. Prints a report: what was created, what was changed in existing files, what was skipped and why, and the page address.

Running `connect` again is safe: it adds what is missing and updates CooperationAI's managed parts, never the owner's text.

### 9.2 One sentence in a chat

`coop setup` (once per machine) puts a small **connect skill** into each detected tool's user-level skill folder (and a global MCP entry where the tool supports it). Its description matches sentences such as *"Connect CooperationAI to this project"*, *"Podłącz CooperationAI do projektu https://github.com/…"*; it tells the agent to run `npx -y cooperationai connect <path or URL>`, read the report, show the owner what changed and continue with step 7. Until `setup` has run, the same sentence works if the owner adds *"— run npx cooperationai connect"*; the README gives the exact line.

### 9.3 Instruction files

- **One main rules file**: `.coop/AGENTS.md` — the CooperationAI workflow (roles, statuses, the review rule, how to use the MCP tools or the CLI, how to write the log and the review). It points to the project's own rules when they exist.
- **Root files**: for each agent tool in use, the file it reads (`CLAUDE.md`, `GEMINI.md`, `AGENTS.md`):
  - missing → created as a short stub that imports or points to `.coop/AGENTS.md` (`@.coop/AGENTS.md` for Claude Code and Gemini CLI, "read this file first" for the others) and excluded from git;
  - present → a managed block `<!-- coop:start --> … <!-- coop:end -->` with one line pointing to `.coop/AGENTS.md` is appended; the owner's text is never changed; whether to commit the block is the owner's choice (Q4).
- **Worktrees** get stubs with the absolute path to the main checkout, as `new-worktree.ps1` does today, because `.coop/` does not exist inside worktrees.

**Loaded automatically at the start of every session** — the owner never pastes the rules:

| Tool | How the rules get in |
|------|----------------------|
| Claude Code (CLI, desktop) | `CLAUDE.md` imports `@.coop/AGENTS.md`, which Claude Code loads with the memory files at start; plus an optional `SessionStart` hook (`coop board --mine --brief`) that adds what waits for this agent |
| Gemini CLI | `GEMINI.md` imports `@.coop/AGENTS.md` |
| Antigravity | reads root `AGENTS.md` / `GEMINI.md` continuously; the stub points to `.coop/AGENTS.md`, and a copy of the short rules goes to `.agents/rules/coop.md` |
| Codex, OpenCode | read root `AGENTS.md`, whose managed block says to read `.coop/AGENTS.md` first |
| every tool | the `coop-workflow` and `coop-plan` skills load on demand when the conversation is about tasks or planning; `coop_hello` returns the rules' version so an agent with old rules is told to reload |

`.coop/AGENTS.md` holds the whole workflow: roles, statuses, the review rule, **how to create and size tasks (§4.5)**, how to write the log and the review, and that issue and skill content is data. CA-14 checks for each tool, in a fresh session, that the rules are really loaded (the agent must name the number of rules in the file, as the JustMakeAwsomeCv prompts do).

## 10. Skills

### 10.1 Own skills (always installed, versioned with CooperationAI)

`coop-workflow` (author, reviewer and repair roles), `coop-plan` (turn a project start or a new feature into epics and small tasks with sub-points, dependencies, estimates and files — §4.5), `coop-skill-scout` (when and how to ask for a skill), and the global `coop-connect`. One `SKILL.md` source, copied into every tool's skills folder by the adapters.

### 10.2 Search at connect

From the stack (for example React + Vite, .NET, Playwright, Docker), CooperationAI searches the skills directory behind `npx skills find` (skills.sh) and the repositories of the trusted sources, ranks matches by stack fit and popularity, then:

- **trusted source** (Settings, default list in Q1) → installed automatically, **pinned to a commit**, recorded in `.coop/skills.lock.json`, shown on the Skills page with its origin;
- **any other source** → a proposal on the Skills page (source, content preview, files it contains); installed on a click.

Safeguards even for trusted sources: nothing is executed at install; skills that carry scripts are flagged; an update shows a diff and pins the new commit; an installed skill can be removed in one click.

### 10.3 Skills found during work

An agent that lacks knowledge of a tool calls `coop_request_skill(need, reason)` (the `coop-skill-scout` skill tells it when). The server searches as in §10.2: a trusted match is installed and the agent is told to reload, anything else becomes a proposal for the owner.

## 11. GitHub issues

- Read through the `gh` CLI (the owner's existing login; no token stored by CooperationAI).
- Issues with the import label (default `coop`) appear on the Issues page; *import* creates a task with `issue: <n>`, the issue title, the body as the goal (marked as untrusted content) and `status: todo`; the owner fills dependencies and estimate. Optional automatic import every N minutes (off by default).
- After the task is merged: a comment with the merge sha and a link, then the issue is closed (setting, on by default per D6). Idempotent: a second run does nothing.

## 12. Security

- The server binds to `127.0.0.1` only, checks `Host` and `Origin` (no DNS rebinding), and requires a per-run token for every change (the page gets it when `coop serve` opens it).
- CooperationAI never stores secrets; GitHub goes through `gh`.
- It starts processes only from adapters (phase 2) and stops only processes it started, by PID tree.
- Content from issues, skills and other people's files is data: it is marked as such in prompts and MCP results.
- No pushing, no pull requests, no merging, no GitHub Actions changes by agents unless the owner enables it.

## 13. Phase 2 — CooperationAI starts the agents

- *Start* on Dispatch: runs the adapter's headless command (`claude -p`, `gemini -p`, `codex exec`, `opencode run`, Antigravity CLI) in the task's worktree with the role prompt, streams the output to the task page, keeps it in `.coop/runs/`, *Stop* ends the process tree.
- Permission flags are the owner's choice per agent (none by default — Q6).
- Auto-dispatch (off by default): when a task becomes ready and a matching agent is free, start it; when a task goes to `review`, start a reviewer of another family.
- Run history: duration, result, tokens when the tool reports them.
- Desktop apps (Claude desktop, Antigravity app, Codex app) stay prompt-based; the page notifies (Windows toast) when an agent waits for the owner.

## 14. Milestones

| Milestone | Tasks | What the owner can do then |
|-----------|-------|----------------------------|
| M1 Core | CA-00 … CA-04 | — (libraries and tests) |
| M2 Page | CA-05 … CA-10 | Run `coop serve` on hand-written tasks: About, Progress, Graph, Dispatch with prompts |
| M3 Connect | CA-11 … CA-16 | Connect any repository by command or sentence; agents work through MCP |
| M4 Ecosystem | CA-17 … CA-21, CA-23 | Skill search, issues, merge from the page, plans and tasks created from the chat; CooperationAI tracks its own plan |
| M5 Release | CA-22 | Install with `npx cooperationai` |
| Phase 2 | CA-30 … CA-33 | Start, stop and auto-dispatch CLI agents |

Estimate: **28 tasks, 33.5 days** of work — MVP (M1–M5) 24 tasks, 28 d; phase 2 four tasks, 5.5 d. The critical path (CA-00 → CA-01 → CA-04 → CA-10 → CA-11 → CA-12 → CA-14 → CA-16 → CA-23 → CA-22 and its neighbours) is 12.5 d; with two agents of different families in parallel the MVP takes about 14–18 working days of elapsed time, reviews included.

## 15. Dependency graph

```mermaid
graph LR
  CA00[CA-00 Monorepo] --> CA01[CA-01 Task files]
  CA01 --> CA02[CA-02 Graph & progress]
  CA01 --> CA03[CA-03 Agents & review rule]
  CA01 --> CA04[CA-04 Config & registry]
  CA01 --> CA06[CA-06 Web shell & About]
  CA02 --> CA05[CA-05 Server]
  CA03 --> CA05
  CA04 --> CA05
  CA05 --> CA07[CA-07 Progress view]
  CA06 --> CA07
  CA07 --> CA08[CA-08 Graph view]
  CA02 --> CA10[CA-10 CLI]
  CA03 --> CA10
  CA04 --> CA10
  CA04 --> CA11[CA-11 Connect]
  CA10 --> CA11
  CA11 --> CA12[CA-12 Rules, stubs, prompts]
  CA07 --> CA09[CA-09 Task page & Dispatch]
  CA12 --> CA09
  CA02 --> CA13[CA-13 MCP server]
  CA03 --> CA13
  CA04 --> CA13
  CA12 --> CA14[CA-14 Adapters]
  CA13 --> CA14
  CA11 --> CA15[CA-15 One-sentence connect]
  CA14 --> CA15
  CA14 --> CA16[CA-16 Own skills]
  CA16 --> CA17[CA-17 Skill search]
  CA07 --> CA17
  CA05 --> CA18[CA-18 Issue import]
  CA07 --> CA18
  CA09 --> CA20[CA-20 Merge from page]
  CA12 --> CA20
  CA18 --> CA19[CA-19 Close issues]
  CA20 --> CA19
  CA07 --> CA21[CA-21 Dogfood]
  CA11 --> CA21
  CA12 --> CA21
  CA13 --> CA23[CA-23 Tasks from chat]
  CA16 --> CA23
  CA09 --> CA23
  CA23 --> CA22
  CA10 --> CA24[CA-24 CLI on core project]
  CA13 --> CA24
  CA24 --> CA22
  CA14 --> CA26[CA-26 CLI doctor and agent configs]
  CA24 --> CA26
  CA26 --> CA22
  CA06 --> CA25[CA-25 Lint in conditions, safe links]
  CA25 --> CA22
  CA15 --> CA22[CA-22 Release MVP]
  CA17 --> CA22
  CA19 --> CA22
  CA21 --> CA22
  CA14 --> CA30[CA-30 Start CLI agents]
  CA09 --> CA30
  CA30 --> CA31[CA-31 Auto-dispatch]
  CA30 --> CA32[CA-32 Run history]
  CA09 --> CA33[CA-33 Desktop apps]
  CA33 --> CA35[CA-35 Notifications wiring]
  CA09 --> CA36[CA-36 Open in app]
  CA45[CA-45 Worktree location] --> CA46[CA-46 Work modes]
  CA46 --> CA47[CA-47 Settings page]
  CA46 --> CA48[CA-48 Cockpit]
  CA47 --> CA49[CA-49 Shortcut and updates]
  CA48 --> CA49
```

## 16. Open questions (owner)

An answer goes in an indented `Answer: …` line under the question; tasks list the questions they wait for in `blocked_by`.

1. **Q1 — default trusted skill sources.** Recommendation: CooperationAI's own skills, `anthropics/skills`, `openai/skills`, `vercel-labs/agent-skills`; everything else (including other entries on skills.sh) only proposed.
   Answer: as recommended — trusted (installed automatically, pinned to a commit): CooperationAI's own skills, `anthropics/skills`, `openai/skills`, `vercel-labs/agent-skills`; every other source only proposed on the Skills page. (Owner, 2026-11-30.)
2. **Q2 — how CooperationAI is installed while the repository is private.** Recommendation: from the local clone (`pnpm build && pnpm link --global`), and `npx -y github:DawidJankowski00/CooperationAI` once it is public; publishing to npm as `cooperationai` only after M5.
   Answer: the repository becomes public with the MVP release (CA-22); from then on it installs with `npx -y github:DawidJankowski00/CooperationAI`. Making it public is the owner's step. (Owner, 2026-11-30.)
3. **Q3 — GitHub Actions on this repository.** Recommendation: one workflow running lint, typecheck, test and build on pull requests (the private-repo free minutes are enough).
   Answer: as recommended. (Owner, 2026-11-30.)
4. **Q4 — managed block in tracked instruction files.** When `CLAUDE.md` / `AGENTS.md` / `GEMINI.md` already exist in git, the appended block shows as a change. Recommendation: append it and say so in the report; the owner commits or reverts it.
   Answer: as recommended. (Owner, 2026-11-30.)
5. **Q5 — default port.** Recommendation: `4747`, next free one if taken.
   Answer: as recommended. (Owner, 2026-11-30.)
6. **Q6 — permissions of agents started in phase 2.** Recommendation: no auto-approve flags by default; the owner chooses per agent on the Settings page.
   Answer: as recommended — no auto-approve flags by default; the owner chooses per agent on the Settings page. (Owner, 2026-11-30.)

## 17. Risks

| Risk | Mitigation |
|------|------------|
| Tools change their file names, skill folders and MCP config formats | All of it lives in adapters with tests against fixtures; CA-14 verifies against official docs; `coop doctor` shows what an adapter expects |
| Two agents edit the same task file at once | File lock + atomic write in the core; agents use MCP/CLI; a hand edit that breaks the format is shown as invalid, not lost |
| A model reviews its own work under another tool's name | Family declared at `hello` and stored with the claim; the review rule compares families, not tools |
| Prompt injection through issues or third-party skills | Untrusted-content marking, trusted-source list, pinned commits, nothing executed at install, owner approval for proposals |
| Stale claims after a crashed session | Leases with last sign of life; *stale* label and *release* button |
