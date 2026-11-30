# MVP Windows End-to-End Release Checklist (CA-22)

- **Date:** 2026-11-30
- **Environment:** Windows, Node.js v26.13.0, pnpm 12.21.0
- **Package under test:** `cooperationai@0.1.0` (`packages/cli/dist/bin.js` with bundled `packages/cli/dist/web/`)
- **Isolation:** Temporary folders under `%TEMP%`, with `COOP_CONFIG_DIR`, `HOME`, and `USERPROFILE` pointed at temp paths (real `%APPDATA%\CooperationAI` untouched).

## 1. Build, bundle and documented install command

- [x] `pnpm install --frozen-lockfile` succeeds offline/cleanly
- [x] `pnpm build` compiles all 6 packages and copies `packages/web/dist` into `packages/cli/dist/web` (`packages/cli/dist/web/index.html` present)
- [x] `packages/cli/package.json` defines `bin.coop` and `bin.cooperationai` pointing to `./dist/bin.js`, `version: "0.1.0"`, `engines.node: ">=24"`, `files: ["dist"]`
- [x] Documented install command `npm install -g ./packages/cli` verified into a clean temporary `npm_config_prefix` + `npm_config_cache`: `coop.cmd` created (`added 1 package in 556ms`), `coop --help` prints `start the local web app and API on http://127.0.0.1`, and installed `coop serve --port 0` starts on `http://127.0.0.1:58384` serving `<title>CooperationAI</title>` with `<meta name="coop-token">`

## 2. New folder (not yet a git repository)

- [x] `coop connect --init-git` initializes `.git`, creates `.coop/`, `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, excludes them in `.git/info/exclude`, and registers `new-app`
- [x] `git status --short` is empty immediately after `coop connect --init-git`
- [x] `coop doctor` reports `✔ rules file: version 2` and `✔ instruction file` for every adapter
- [x] `coop task new --title "Add landing page" ...` creates `NA-00` (`todo`)
- [x] `coop board` lists `NA-00` as `READY`

## 3. Existing git repository (`package.json`, tracked `CLAUDE.md`, tracked `.mcp.json`)

- [x] `coop connect` detects stack (`Node.js, React`), appends the managed block to tracked `CLAUDE.md` (per Q4), excludes newly created `AGENTS.md` / `GEMINI.md` / `.coop/`, and registers `existing-app`
- [x] `git status --short` shows only ` M CLAUDE.md` (tracked `.mcp.json` untouched)
- [x] `coop doctor` reports rules v2 and instruction files ok
- [x] `coop progress` writes `.coop/PROGRESS.md` and `.coop/PROGRESS.html`

## 4. Bundled `coop serve` (web app + REST API)

- [x] `node packages/cli/dist/bin.js serve --port 0 --project <existing-app>` starts on `127.0.0.1:<ephemeral-port>` (observed: `http://127.0.0.1:50746`)
- [x] `GET /` returns HTTP 200 with bundled web app HTML containing `<title>CooperationAI</title>` and injected `<meta name="coop-token" ...>`
- [x] `GET /api/v1/health` returns `{"ok":true}`
- [x] `GET /api/v1/projects` returns both registered projects (`existing-app`, `new-app`)
- [x] Foreign `Host` header is refused with HTTP 403 (covered by `commands.test.ts`)
- [x] Process stops cleanly by PID; temp folders removed

## 5. User guides and install path (Q2)

- [x] English guides in `docs/guides/en/` (install, connect by command and one sentence, dispatch, worktrees, review, merge, issues, skills)
- [x] Polish guides in `docs/guides/pl/` (matching EN structure)
- [x] `README.md` updated with 5-minute quickstart (`pnpm build && npm install -g ./packages/cli`), plainly noting that direct `npx` / npm install is not available yet (tracked in `CA-41`)

## Publishable package (CA-41, 2026-11-30, Windows, Node v26.13.0, npm 11.20.0)

- [x] `pnpm release:pack` builds `packages/cli/release/` (one bundled `bin.js`, `web/`, `skills/` with the four own skills, README) and `packages/cli/cooperationai-0.1.0.tgz` (~260 kB). Its dependencies are npm packages only: `@fastify/static`, `@modelcontextprotocol/sdk`, `fastify`, `zod`
- [x] `pnpm release:verify`: installed from the tarball into a clean temporary prefix with an empty npm cache, own HOME and CooperationAI config → `coop --help` ✔, `coop connect --init-git` ✔, own skills installed (`.claude/skills/coop-workflow/SKILL.md`, with a fake `claude` on PATH) ✔, `coop serve --port 0` serves `<title>CooperationAI</title>` ✔ and lists the connected project ✔
- [x] `npx -y --package <tarball> coop help` prints the help (empty temporary npm cache). Without `--package`, npm treats a file path as the command and runs nothing.
- [x] Released by hand on 2026-11-30 (GitHub Actions minutes used up): tag `v0.1.0` and a GitHub Release with `cooperationai-0.1.0.tgz`; `npm publish` by the owner (2FA), `cooperationai@0.1.0` on npm with the same shasum `dfabbd00…` as the verified file. From a clean folder and an empty npm cache, `npx -y cooperationai help` prints the help and `npm install -g cooperationai` installs `coop`
