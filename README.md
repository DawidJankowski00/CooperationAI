# CooperationAI

A local web app and command line tool that lets several AI coding agents — Claude Code, Antigravity, Gemini CLI, Codex, OpenCode and others, in their CLI and desktop versions — work on one project together:

- a plan split into small tasks with dependencies ("task 3 starts after task 1 is merged");
- a page on `http://127.0.0.1` with information about the project, a progress bar to 100 %, the queue of remaining tasks and who is doing what right now;
- the owner hands tasks to agents from the page; a finished task is marked *to review* and only an agent of **another model family** may review it;
- agents create tasks themselves from the chat — the first plan of a project or a new feature, split into small tasks with sub-points;
- connect any new or existing repository with one sentence in an agent chat (*"Connect CooperationAI to this project"*) or one command (`coop connect`);
- instruction files for every agent (`CLAUDE.md`, `GEMINI.md`, `AGENTS.md`) pointing to one rules file, loaded automatically;
- skills found for the project's stack, installed from trusted sources;
- GitHub issues imported as tasks and closed after the merge.

Everything runs on your machine; nothing goes to a cloud service.

## Status

In development (MVP). CooperationAI tracks its own plan: this repository is connected to itself by [`.coop/config.json`](.coop/config.json), with the tasks in `docs/plans/tasks` and the owner questions in §16 of the main plan.

- Plan: [docs/plans/00-main-plan.md](docs/plans/00-main-plan.md)
- Tasks and workflow: [docs/plans/tasks/](docs/plans/tasks/README.md)
- Rules for agents working on this repository: [AGENTS.md](AGENTS.md)
- Progress page: http://127.0.0.1:4747 — run `pnpm build`, then `node packages/cli/dist/bin.js serve` in the repository root
- Progress files: [.coop/PROGRESS.md](.coop/PROGRESS.md) and `.coop/PROGRESS.html`, generated (not committed) by `node packages/cli/dist/bin.js progress`
