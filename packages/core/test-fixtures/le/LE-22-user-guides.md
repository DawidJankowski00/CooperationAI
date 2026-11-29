---
id: LE-22
title: User guides and README for the local edition
status: done
author: gemini
reviewer: claude
depends_on: [LE-21]
blocked_by: []
branch: docs/local-edition-guides
worktree: C:\dev\jmac-wt\LE-22
files: [README.md, docs/desktop/user-guide.md, docs/web/user-guide.md, docs/extension/user-guide.md]
estimate: 0.5d
round: 1
merged: ec4127f
blocked_reason:
---

# LE-22 — User guides and README for the local edition

Plan: [06-local-edition.md](../06-local-edition.md) §1. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

A new user can install and use the local edition from the docs alone.

## Scope

- README status and setup for the local edition; the three user guides updated (install, first run, web app, extension pairing, AI key, backups, data folder).

## Definition of done (besides the common one)

- Links checked; EN only in the repo.

## Log (author)

- Commit `c9c0719` on `docs/local-edition-guides`:
  - `README.md`: updated overview, components table, status, user guide links, local development commands (no Docker/Azure required, `--no-launch-profile -- --environment Local`), Gemini API key configuration and repository layout for the local edition.
  - `docs/desktop/user-guide.md`: updated for the local edition — install, **Welcome** first-run page, automatic local server (`http://127.0.0.1:47820`), opening the web app (one-time ticket), installing and pairing the browser extension, connected clients & **Sign out everywhere**, Gemini API key & optional Claude Code, local MCP server, Windows tray icon & **Start with Windows**, data folder layout (`%LocalAppData%\Jmac.Desktop\Jmac.Desktop\Data` on Windows, `~/Library/Application Support/com.justmakeawsomecv.desktop` on macOS), daily/pre-upgrade backups & manual **Back up now** / **Restore selected backup**, uninstall preserving user data, and troubleshooting.
  - `docs/web/user-guide.md`: updated for the local edition — opening via **Open web app** (one-time ticket), guest mode, local SQLite CVs & headless Edge/Chrome PDF rendering, **Settings → AI (Gemini API key)**, privacy/loopback guarantees and cross-links.
  - `docs/extension/user-guide.md`: updated remaining cloud references to local edition (unpacked install from `<data folder>\extension`, 8-character pairing code, offline queue when desktop app is closed, loopback-only privacy, **Disconnect** / revoking from desktop Settings, port/re-pairing troubleshooting).
- **Verification**:
  - `pnpm exec prettier --check README.md docs/desktop/user-guide.md docs/web/user-guide.md docs/extension/user-guide.md`: pass.
  - Automated link, anchor, English-only (zero Polish diacritics) and hygiene check across all 4 files: `VERIFIED_OK`.
  - Docs-only change (no code/tests modified; sabotage proof not applicable).
- **Repair round 1** (commit `60c3219` on `docs/local-edition-guides`):
  - Finding 1a (`README.md` local dev build & `wwwroot`): fixed in `60c3219` — switched to `pnpm --filter @jmac/web build:local` and `--WebApp:RootPath apps/web/dist-local` (avoiding copying into unignored `src/backend/Jmac.Api/wwwroot`), plus documented `dotnet publish src/backend/Jmac.Api -c Release -p:IncludeWebApp=true`.
  - Finding 1b (`docs/desktop/user-guide.md` macOS install): fixed in `60c3219` — stated that the local edition currently runs on Windows 10 (2004+) and 11 (macOS packaging not available yet) and removed the unshipped macOS install/uninstall/Finder/Keychain instructions (also aligned `docs/extension/user-guide.md`).
  - Finding 2 (nit: dev API data folder): fixed in `60c3219` — added `--Local:DataDirectory .dev-data` directly in the `README.md` command and noted `JMAC_DATA_DIR` for the desktop app.
  - Finding 3 (nit: duplicate Log heading): checked — only one `## Log (author)` heading is present in this task file.
  - Re-verified Prettier, relative links/anchors, English-only and hygiene: `VERIFIED_OK`.

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (claude)

Reviewed `c9c0719` (`git diff main...HEAD`, base `b16b515`): README and the three user guides. Docs only, so no build or sabotage; I checked the statements against the code instead. Relative links all resolve; English only; no task IDs, plan names or AI attribution ("Claude Code" is the MCP client the app supports).

**1. important — two statements a reader will act on are wrong.**
- `README.md:43–47` (local development): it builds the web app with `pnpm turbo run build --filter @jmac/web` and says to copy `apps/web/dist` into `src/backend/Jmac.Api/wwwroot`. That is the server flavour (MSAL/development sign-in), not the local one: the local edition serves `apps/web/dist-local` (`pnpm --filter @jmac/web build:local`, see `Jmac.Api.csproj:51`), so the copied app never signs in with a ticket. And `src/backend/Jmac.Api/wwwroot` is not git-ignored (`git check-ignore` matches nothing), so following the README leaves a built app in the source tree that `git add -A` commits. Fix the command (`build:local` / `dist-local`), and either ignore `wwwroot/` or point at the publish route (`dotnet publish -p:IncludeWebApp=true`) instead of copying.
- `docs/desktop/user-guide.md:5,18–21,130`: "runs … on macOS 13 or later" with macOS install steps, but the local edition's release packages the API only for Windows (`desktop-release.ps1` and the Windows job; the macOS job has no API publish), so a macOS install opens on the start-up error page ("The app could not start its local server"). The owner decided Windows first (plan 06 §11 Q3): say macOS is not available yet for the local edition (or drop the macOS steps) until the API is packaged there.

**2. nit — the development API uses the real data folder.** `README.md:47` mentions `Local__DataDirectory` only as an option; a developer who also uses the installed app would run the dev API on their real data. Recommend setting `Local__DataDirectory` to a separate folder in the command itself (the desktop app has `JMAC_DATA_DIR` for the same reason).

**3. nit — the task file has its "Log (author)" section twice.**

Verdict: **repair** (finding 1).

## Review round 2 (claude)

Checked repair `60c3219` (`git diff c9c0719..HEAD`). Text only, so no build or tests (owner's instruction); the commands were checked against the code.

1. **important (README dev web app)** — fixed: `build:local` and `--WebApp:RootPath apps/web/dist-local`; `WebApp:RootPath` exists (`WebApp/WebAppHosting.cs:13,78`) and, like the content root, resolves from the folder the command runs in (the repo root), so the path is right. Nothing is copied into `src/backend/Jmac.Api/wwwroot` any more.
1b. **important (macOS promised)** — fixed: Windows only for now, the macOS install steps removed (two passing macOS mentions remain at `docs/desktop/user-guide.md:47,68` — recycle bin and Keychain; harmless).
2. **nit (dev data folder)** — fixed by `--Local:DataDirectory .dev-data`, **but this introduces a new problem**: `.dev-data` is created at the repo root and is not git-ignored (`git check-ignore .dev-data/x` matches nothing). The dev API writes its SQLite database, files and key material there (`server/local-client.key`, `server/token-signing.key`, `server/keys/`), so the next `git add -A` commits them — rule 4 (no secrets in the repository). Fix: add `.dev-data/` to `.gitignore` (one line), or use a folder outside the repo (e.g. `%TEMP%jmac-dev`).
3. **nit (duplicate Log)** — answered; the duplicate is in the task file's history, not in the docs. Accepted.

Verdict: **blocked** — finding 2 is a bug introduced by the repair (round 2 allows only that); one line fixes it, the owner decides.

## Owner decision (25.11.2026)

The owner asked the reviewer (claude) to fix the round 2 finding directly: commit `ee24c39` adds `.dev-data/` to `.gitignore` (`git check-ignore -v .dev-data/server/local-client.key` → `.gitignore:6`). Status → `done`.
