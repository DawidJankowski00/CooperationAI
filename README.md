# CooperationAI

A local web app and command line tool that lets several AI coding agents — Claude Code, Antigravity, Gemini CLI, Codex, OpenCode and others, in their CLI and desktop versions — work on one project together:

- a plan split into small tasks with dependencies ("task 3 starts after task 1 is merged");
- a page on `http://127.0.0.1` with information about the project, a progress bar to 100 %, the queue of remaining tasks, dependency graph, run history and who is doing what right now;
- the owner hands tasks to agents from the page (prompts, Open in app, Start headless CLI, optional Auto-dispatch); a finished task is marked *to review* and only an agent of **another model family** may review it;
- agents create tasks themselves from the chat — the first plan of a project or a new feature, split into small tasks with sub-points;
- connect any new or existing repository with one sentence in an agent chat (*"Connect CooperationAI to this project"*) or one command (`coop connect`);
- instruction files for every agent (`CLAUDE.md`, `GEMINI.md`, `AGENTS.md`) pointing to one rules file, loaded automatically;
- skills found for the project's stack, installed from trusted sources with commit pinning and symlink safety;
- GitHub issues imported as tasks and closed after the merge;
- optional Windows desktop toast notifications with quiet hours.

Everything runs on your machine; nothing goes to a cloud service.

## Quick start (5 minutes)

Requires **Node.js 24+** and **git**.

### Install from a local clone

```powershell
git clone https://github.com/DawidJankowski00/CooperationAI.git
cd CooperationAI
pnpm install --frozen-lockfile
pnpm build
npm install -g ./packages/cli
```

### Install the package (once it is published)

```powershell
npx -y cooperationai help          # run without installing
npm install -g cooperationai       # or install the `coop` command
```

The package is one bundled CLI with the web app and the own skills. Publishing it is the owner's
step; see [Publishing](docs/guides/en/01-install-and-connect.md#publishing-the-package-owner).
`npx github:…` does not work for this repository: it is a pnpm workspace that has to be built first.

### Connect a project and open the web app

```powershell
cd C:\dev\my-project
coop connect            # or: coop connect --init-git in a brand-new folder
coop doctor
coop serve --open       # opens http://127.0.0.1:4747 with the bundled web app
coop shortcut           # Windows: a desktop shortcut that does it without a terminal
```

Or run `coop setup` once, then type **"Connect CooperationAI to this project"** in any agent chat.

## User guides

- **English:** [docs/guides/en/README.md](docs/guides/en/README.md)
  1. [Install and connect](docs/guides/en/01-install-and-connect.md)
  2. [Dispatch, worktrees, review and merge](docs/guides/en/02-dispatch-and-review.md)
  3. [GitHub issues and skills](docs/guides/en/03-issues-and-skills.md)
- **Polski:** [docs/guides/pl/README.md](docs/guides/pl/README.md)
  1. [Instalacja i podłączenie](docs/guides/pl/01-instalacja-i-polaczenie.md)
  2. [Przydzielanie, worktree, review i merge](docs/guides/pl/02-przydzielanie-i-review.md)
  3. [GitHub issues i skille](docs/guides/pl/03-issues-i-skille.md)

## Status

MVP complete (including Phase 2 automation: CLI runs, run history, auto-dispatch, desktop deep links, Windows toast notifications). CooperationAI tracks its own plan in [`.coop/config.json`](.coop/config.json):

- Plan: [docs/plans/00-main-plan.md](docs/plans/00-main-plan.md)
- Tasks and workflow: [docs/plans/tasks/](docs/plans/tasks/README.md)
- Rules for agents working on this repository: [AGENTS.md](AGENTS.md)
- Windows end-to-end release checklist: [docs/quality/mvp-e2e-checklist.md](docs/quality/mvp-e2e-checklist.md)

## License

[MIT](LICENSE) © 2026 Dawid Jankowski
