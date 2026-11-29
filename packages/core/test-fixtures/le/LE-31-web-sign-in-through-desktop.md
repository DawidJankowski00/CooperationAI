---
id: LE-31
title: Web app: the sign-in button signs in through the desktop app
status: done
author: claude
reviewer: gemini
depends_on: [LE-28, LE-29]
blocked_by: []
branch: feat/web-sign-in-through-desktop
worktree: C:\dev\jmac-wt\LE-31
files: [apps/web/src/features/account/**, apps/web/src/features/cv-editor/EditorPage.tsx, apps/web/src/features/landing/**, apps/web/src/i18n/**, src/desktop/**, tests/**]
estimate: 1d
round: 0
merged: dc4bc33
blocked_reason: 
---

# LE-31 — Web app: the sign-in button signs in through the desktop app

Plan: [06-local-edition.md](../06-local-edition.md) §6, §9, §16. Common definition of done: [README](README.md#common-definition-of-done-every-task).

Owner's wish (25.11.2026): the web app has a sign-in button that should really sign in. Today it leads to a page that says to open the web app from the desktop app; the texts still speak of the cloud ("Zaloguj się, aby trzymać CV w chmurze").

## Goal

One click on the sign-in button opens the web app signed in, when the desktop app is installed.

## Scope

- The page cannot make a ticket itself (only the owner's token may, rule 10). The button opens an address of the app's own protocol (for example `justmakeawsomecv://open-web?return=/editor`); the desktop app (started or already running) asks the API for a ticket and opens `/signin#ticket=…` in the browser.
- The desktop app registers the protocol for the current user at its start (HKCU), keeps it pointing at the installed version, and removes it on uninstall. The return address is checked like `safeReturnPath` on both sides; nothing else is taken from the address.
- A second start of the app hands the address to the running one.
- When nothing answers, the page says what to do (start the app from the Start menu, then try again).
- Texts in EN and PL without the cloud.

## Definition of done (besides the common one)

- Tests: the protocol address parsing (foreign hosts, scripts, other actions refused), registration and removal (a test registry key), the hand-over to a running app, the page (Vitest) and the ticket flow against a real API process. Sabotage of the checks in the Log.
- Manual check by the owner in Chrome and Edge.

## Log (author)

- Commit `9802dec` on `feat/web-sign-in-through-desktop` (from `main` `82e5754`, with LE-28 and LE-29).
- **Web:** the sign-in page of the local edition has a link to `justmakeawsomecv://open-web?return=…` (`safeReturnPath`), says what happens, and signs in by itself when another tab of the same browser stored the session (`storage` event → `recheck`). The editor's sign-in button opens the app and shows that page. Texts without the cloud (EN, PL).
- **Desktop:** `WebAppLink` (Core) takes only a page of the web app from the address; `WebAppProtocol` registers it under HKCU at every start (not with `JMAC_DATA_DIR`) and removes it on uninstall only when it is this program's; `WebAppOpener` gets a ticket from the API that already runs and opens the default browser. Otherwise the app starts normally and opens the page after the start (`PendingWebApp`).
- **Decision (hand-over):** nothing is passed between processes. The second start does the work itself with the same key and ends; with another app process running it waits up to 25 s for the API. A first run shows only the first-run page.
- **Security:** any site can try to open the address (the browser asks the user): the only effect is the local web app signed in, at a checked page, in the user's default browser. The key is sent only to `127.0.0.1`. An address of the scheme never reaches Velopack's arguments (`SetArgs([])`).
- **Sabotage** (all compiled, restored; failing tests): S1 `//`, S2 backslash, S3 control characters, S4 other actions, S5 a link among other arguments, S6 unchecked page in the ticket address → `WebAppLinkTests`; S7 pending page kept, S8 not opened → `StartupViewModelTests`; S9 port of a foreign address, S10 no waiting, S11 another installation's registration removed, S12 ticket without the owner → `WebAppSignInTests`; S13 link to another site, S14 other tab not noticed → `localAuth.test.ts`; S15 app opened in every edition, S16 button does not open it → `EditorPage.test.tsx`.
- **Local checks:** format (both solutions), Release builds 0 warnings, OpenAPI unchanged, `pnpm turbo run build test lint` 15/15, `format:check`; `dotnet test` 990 passed / 0 failed / 3 skipped; `desktop-release.ps1` packs (the entry point changed).
- **Not run:** the built app with a link: it would use the owner's port 47820 while the installed app runs, and open the owner's browser. No test covers `Program.Main` itself. No Playwright test of the link (an external address).
- **For the owner after installing:** the button in Chrome and Edge, with the app running and not running; the default browser may differ from the one clicked in.

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (gemini)

- **Scope & rules check (`git diff main...HEAD`, `9802dec`):**
  - Protocol parsing (`WebAppLink`) accepts only a single `justmakeawsomecv://open-web` argument, rejects foreign hosts/ports/userinfo/paths/fragments/control chars/`//`/`\`/`/signin`, and matches `safeReturnPath` on the web side.
  - Registry handling (`WebAppProtocol`) writes only to `HKCU\Software\Classes`, skips registration when `JMAC_DATA_DIR` is set (`DataFolderResult.IsUsual == false`), and `Unregister()` removes the key only if it still points to the current executable.
  - Hand-over (`WebAppOpener`, `Platforms/Windows/Program.cs`) sends the DPAPI-protected local client key strictly to `http://127.0.0.1:<port>/`, waits up to 25 s when another desktop process is running, falls back to normal startup + `PendingWebApp` otherwise, and strips any scheme URL from Velopack (`SetArgs([])`).
  - Web UI (`SignInPage.tsx`, `EditorPage.tsx`, `i18n/en.ts`, `i18n/pl.ts`, `shared/auth/index.ts`): sign-in triggers `justmakeawsomecv://open-web?return=…`, listens to `storage` for cross-tab sign-in (`recheck()`), shows fallback instructions, and removes cloud wording in EN/PL.
  - Clean merge onto `main` (`git merge-tree --write-tree main HEAD` exit 0); 0 references to task IDs, plans, or AI attribution in the diff.
- **Local checks in `C:\dev\jmac-wt\LE-31`:**
  - `dotnet format --verify-no-changes` (both `JustMakeAwsomeCv.slnx` and `src/desktop/Jmac.Desktop.slnx`) — passed.
  - `dotnet build -c Release` (both solutions) — 0 warnings, 0 errors.
  - `dotnet test -c Release --no-build --max-parallel-test-modules 3 JustMakeAwsomeCv.slnx` — 990 passed, 0 failed, 3 skipped (993 total).
  - `pnpm turbo run build test lint` — 15/15 tasks successful (`@jmac/web` 121 passed).
- **Sabotage repeated:** weakened `//` check in `src/desktop/Jmac.Desktop.Core/Local/WebAppLink.cs:54` (`"//"` → `"///"`) → `WebAppLinkTests` failed (2/24: `Takes_a_page_of_the_web_app` and `The_ticket_address_returns_to_the_page_and_stays_on_this_computer`, exit code 2); restored via `git checkout --`, re-ran → 24/24 passed; `git status --short` clean.
- **Findings:**
  - `nit` `src/desktop/Jmac.Desktop/Platforms/Windows/Program.cs:56`: `Process.GetProcessesByName(current.ProcessName)` returns `Process` instances that are not disposed. Harmless because the helper process exits right after opening the browser (or GC finalizes them on a normal start).
- **Verdict:** **approved (`done`)** — no `important` findings. Ready for the owner's manual Chrome/Edge check and merge.

Post-merge (owner's merge, claude): one full check on `main` `dc4bc33` — format, both Release builds, pnpm 15/15, 990 passed / 0 failed / 3 skipped. The Playwright test fixed in LE-32 (`759945f`) still fails on `main` until LE-32 is merged.
