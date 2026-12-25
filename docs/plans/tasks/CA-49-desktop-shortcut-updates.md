---
id: CA-49
title: Desktop shortcut and a notice about a new version
area: CLI, server, web app
kind: task
parent:
origin: owner
status: done
assignee:
author: claude-code
author_family: claude
reviewer: antigravity
reviewer_family: gemini
depends_on: [CA-47, CA-48]
blocked_by: []
files: [packages/cli/src/**, packages/server/src/**, packages/web/**, docs/guides/**]
estimate: 1d
branch: feat/shortcut-and-updates
worktree: C:\dev\CooperationAI-wt\CA-49
round: 1
merged: 55198ea
issue:
blocked_reason:
---

# CA-49 — Desktop shortcut and a notice about a new version

Plan: [00-main-plan.md](../00-main-plan.md) §9.1. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

The app opens with a double click, without a terminal, and says when there is a newer version.

## Scope

- [x] `coop shortcut [--remove]`: a Windows desktop shortcut that starts the server in the background (or finds the running one) and opens the cockpit in its own window
- [x] Stopping the server from the Settings page
- [x] The Settings page shows the installed version and the newest one on npm; checked at most once a day, can be turned off, sends nothing about the user or the projects
- [x] The commands to update, and which connected projects need `coop connect` (older rules file)
- [x] `coop --version`

## Definition of done (besides the common one)

- Tests never create anything on the real desktop

## Log (author)

- **`coop app [--no-open]`** (`packages/cli/src/app.ts`): finds the running server or starts `coop serve` detached (output in `server.log` of the config folder), then opens the page in its own window (Edge, then Chrome, with `--app=`; else the default browser). `coop serve` records itself in `server.json`; the record counts only when the server at `127.0.0.1` answers `/health` with the same random id. Two double clicks at once start one server (file lock).
- **`coop shortcut [--remove]`** (`shortcut.ts`, Windows): a `.lnk` for `node … bin.js app`, made by PowerShell; paths reach the script through environment variables, never as code. Refused from the temporary folder of `npx`. A shortcut with the same name that is not ours is neither overwritten nor removed. The icon is generated into the config folder. The desktop is `COOP_DESKTOP_DIR` when set; the test helper always sets it.
- **Updates** (`packages/server/src/updates`): npm is asked for `cooperationai/latest` when a page is open, at most once a day (failed tries count), with only an `accept` header; the answer must be a plain `x.y.z`. State in `updates.json`, on by default, turned off on Settings. Without a version (tests, development) npm is never asked.
- **Settings → CooperationAI on this computer**: running and newest version, how to update, projects with older rules (`coop connect "<path>"`), "Stop the server" (needs the token; asks again when agents started from the page work). A "New version" link is at the top of every page.
- `/` opens the project opened last instead of always the first one, so the shortcut comes back to the right cockpit.
- `verify-release.mjs` also checks `coop --version` and `coop app` in the packed package; all 9 checks passed.
- Outside the scope, test only: "does not run while something merges" (CA-48) asked for the checks before the merge surely held the lock and failed once under load; it waits for the lock now.

Known limits: the shortcut starts `node.exe` minimised, so a taskbar button may flash for a moment. It keeps the paths of Node and of the package: after moving Node, run `coop shortcut` again. A running `coop serve` of 0.2.0 or older is not recognised, so a second server starts on the next free port.

Not checked: a real double click on the shortcut and the Edge window (tests must not touch the real desktop; the pieces are tested apart); macOS and Linux.

### Sabotage (each restored)

- 1 any server on the recorded port is taken → "uses the running one…" fails: expected `{ id: 'other' }` to be null
- 2 a record with another address is asked → the same test fails (it passed at first and asked `example.com`; the test was made stricter and stays on this computer)
- 3 no lock while starting → "only one for two clicks at once" fails: expected 2 to be 1
- 4 a stopping server removes any record → "removes only its own record" fails
- 5 a shortcut into the npx folder → "is refused…" fails
- 6 a foreign shortcut is overwritten → "creates it on the given desktop…" fails: promise resolved instead of rejecting
- 7 npm asked every time → "asks at most once a day…" fails: length 1 but got 2
- 8 npm asked although turned off → "asks nothing when turned off…" fails
- 9 any text from npm accepted → "offline or with a strange answer…" fails (passed at first; the test was made stricter)
- 10 the owner's own rules count as old → "are those with older or missing rules…" fails
- 11 stops although agents work → "stops only with the token…" fails: 200 instead of 409

### Checks

lint, format, typecheck, build ✔; vitest 52 files / 1236 tests ✔; Playwright 59/59 ✔ (before the last commit, which changes only a vitest file).

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (antigravity, gemini)

Verdict: **done**.

- Reviewed commits `82b9694`, `d3de167`, `b7aed48`, `e33a9db` (`git diff main...HEAD`, 29 files) in `C:\dev\CooperationAI-wt\CA-49`.
- Scope & correctness:
  - `coop app [--no-open]` (`packages/cli/src/app.ts`) verifies `server.json` strictly against `127.0.0.1` + matching random `id` on `/api/v1/health`, guards concurrent starts with a file lock, spawns `coop serve` detached with output in `server.log`, and opens Edge/Chrome in `--app=` mode (fallback: default browser).
  - `coop shortcut [--remove]` (`packages/cli/src/shortcut.ts`) passes all paths via environment variables to PowerShell (no code injection), refuses `_npx` temporary paths, refuses to overwrite/remove foreign shortcuts, generates the `.ico` into configDir, and respects `COOP_DESKTOP_DIR` (always set in `testProject` and `app.test.ts`, never touching the real desktop).
  - `coop --version` / `-v` (`packages/cli/src/run.ts`) prints the `cooperationai` package version (text or `--json`).
  - `UpdateChecker` (`packages/server/src/updates/index.ts`) queries `https://registry.npmjs.org/cooperationai/latest` at most once per 24 h (including failed attempts) with only an `accept` header, validates plain `x.y.z`, skips checks when `version` is `null` or disabled, and `needsConnect` flags only missing or older CooperationAI-managed rules files.
  - `GET /api/v1/app`, `PUT /api/v1/settings/updates`, and `POST /api/v1/app/stop` (behind the per-run token hook, returning `409` when active runs exist unless `force: true`) are wired cleanly to `AppPanel.tsx`, `Layout.tsx` (`UpdateNotice`), and `last-project.ts`, with complete PL/EN i18n and guides.
- Checks run in `C:\dev\CooperationAI-wt\CA-49` (`E2E_PORT=4349`):
  - `pnpm lint`: 0 errors
  - `pnpm format:check`: clean
  - `pnpm typecheck`: 0 errors
  - `pnpm exec vitest run --maxWorkers=4`: 52/52 files, 1236/1236 tests passed
  - `pnpm build`: clean (`bundle:web` succeeded)
  - `pnpm --filter @cooperationai/web exec playwright test --workers=4`: 59/59 passed
- Sabotage repeated: removed `!state.enabled` guard in `UpdateChecker.isDue` (`packages/server/src/updates/index.ts`) → `vitest run packages/server/src/updates/updates.test.ts -t "asks nothing when turned off"` failed (`SABOTAGE_EXIT=1`, fetched `0.3.0` while disabled). Restored cleanly (`git status --short` empty).
