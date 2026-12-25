# 1. Install and connect a project

[Polska wersja](../pl/01-instalacja-i-polaczenie.md) · [All guides](README.md)

## Requirements

- **Node.js 24+** (`.nvmrc`: 26)
- **git** on `PATH`
- Optional: **GitHub CLI (`gh`)** signed in if you want to import and close GitHub issues

## Install `coop`

### From a local clone

```powershell
git clone https://github.com/DawidJankowski00/CooperationAI.git
cd CooperationAI
pnpm install --frozen-lockfile
pnpm build
npm install -g ./packages/cli
```

Verify:

```powershell
coop --help
```

### From npm (once the package is published)

```powershell
npx -y cooperationai help
npm install -g cooperationai
```

### From a package file (`.tgz`)

A package built with `pnpm release:pack` (or attached to a GitHub release) installs the same way:

```powershell
npm install -g .\cooperationai-0.2.0.tgz
npx -y --package .\cooperationai-0.2.0.tgz coop help
```

With a file or a URL, `npx` needs `--package <file>` and the command name (`coop`).

`npx github:DawidJankowski00/CooperationAI` does **not** work: the repository is a pnpm workspace
whose packages are built first.

### Publishing the package (owner)

```powershell
pnpm install --frozen-lockfile
pnpm release:pack      # builds, bundles packages/cli/release/ and writes packages/cli/cooperationai-<version>.tgz
pnpm release:verify    # installs that file into a temporary folder and checks coop help, connect and serve
npm publish packages\cli\cooperationai-<version>.tgz
```

`pnpm release:pack` refuses a package with a `workspace:` dependency, an unbundled
`@cooperationai/*` import, or without the web app or the own skills. `release:verify` needs the npm
registry for the package's dependencies.

## Connect a project

You can connect any repository in two ways: by **one command** or by **one sentence in an agent chat**.

### Option A — by command (`coop connect`)

- **Existing git repository:**

  ```powershell
  cd C:\dev\my-project
  coop connect
  ```

- **Brand-new folder (not a git repository yet):**

  ```powershell
  mkdir C:\dev\new-app
  cd C:\dev\new-app
  coop connect --init-git
  ```

- **Clone from a git URL and connect:**

  ```powershell
  coop connect https://github.com/owner/repo.git --into C:\dev\repo
  ```

What `coop connect` creates (and excludes locally in `.git/info/exclude`, so `git status` stays clean):
- `.coop/config.json`, `.coop/plan.md`, `.coop/tasks/_template.md`, `.coop/AGENTS.md`
- instruction stubs (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`) pointing to `.coop/AGENTS.md` (if a file already exists in git, a small managed block is appended; nothing is overwritten)
- untracked agent MCP configs (`.mcp.json`, `.codex/config.toml`, `opencode.json`, …) and CooperationAI's own skills (`coop-workflow`, `coop-plan`, `coop-skill-scout`). Git-tracked agent configs are left untouched and reported with instructions.
- registers the project in your machine registry (`%APPDATA%\CooperationAI\projects.json` on Windows)

### Option B — by one sentence in an agent chat

Run `coop setup` once on your computer:

```powershell
coop setup
```

(Add `--mcp` if you also want CooperationAI's MCP server registered globally in your agent tools; `--remove` undoes everything cleanly.)

Then open any agent chat (Claude Code, Antigravity, Gemini CLI, Codex, OpenCode) in your project folder and say:

> **"Connect CooperationAI to this project"**

The agent loads the global `coop-connect` skill, runs `coop connect` for you, and offers to draft the initial plan.

## Check the setup and open the web app

```powershell
coop doctor
coop serve --open
```

`coop serve` starts the local server on `http://127.0.0.1:4747` (or the next free port) with the bundled web app. Stop it any time with `Ctrl+C`.

### Without a terminal

```powershell
coop shortcut
```

puts **CooperationAI** on the Windows desktop. A double click starts the server in the background (or finds the running one) and opens the app in its own window (Edge or Chrome, else your default browser). `coop shortcut --remove` removes it. `coop app` does the same from a terminal, on every system. Install the package first (`npm install -g cooperationai`): `npx` keeps it in a temporary folder. Closing the window does not stop the server; stop it on **Settings → CooperationAI on this computer**.

### Updating

When npm has a newer version, a **New version** link appears at the top of every page. **Settings** shows both versions, the commands to update and the projects that need `coop connect` again because their rules for agents are older. The app asks npm for the version number at most once a day, sends nothing about you or your projects and installs nothing by itself; the check can be turned off there. `coop --version` prints the installed version.
