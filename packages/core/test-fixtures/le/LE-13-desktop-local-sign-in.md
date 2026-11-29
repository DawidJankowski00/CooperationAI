---
id: LE-13
title: Desktop: local sign-in and the first-run page
status: done
author: claude
reviewer: gemini
depends_on: [LE-07, LE-12]
blocked_by: []
branch: feat/desktop-local-sign-in
worktree: C:\dev\jmac-wt\LE-13
files: [src/desktop/Jmac.Desktop.Infrastructure/Auth/**, src/desktop/Jmac.Desktop.Core/ViewModels/SignIn*, src/desktop/Jmac.Desktop/Views/SignIn*, src/desktop/Jmac.Desktop/MauiProgram.cs, src/desktop/Jmac.Desktop.Infrastructure/SharedConnection.cs]
estimate: 1d
round: 0
merged: 47123cc
blocked_reason:
---

# LE-13 — Desktop: local sign-in and the first-run page

Plan: [06-local-edition.md](../06-local-edition.md) §6, §9 (desktop). Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

Starting the app is enough: no sign-in, the API starts with it, and the first start asks only for the name, e-mail and language.

## Scope

- Extract the default data directory path rule (`DesktopPaths.DefaultDataDirectory`) and a shared `LocalClientSecret` reader (DPAPI `CurrentUser` over 32 bytes) into `Jmac.SharedKernel` (or a shared helper referenced by API, desktop and MCP) so all three share one source of truth (deferred from LE-07).
- `AuthService` gets a `Local` method (secret → token, refreshed before expiry); the app start awaits `LocalApiHost`.
- First-run page (name, e-mail for the CV, language) saved to the account; later starts skip it.
- Local build: API address setting and the Microsoft sign-in button hidden; `connection.json` points at the local API.
- A start-up error page when the API does not start (Try again, open the log).

## From the spike (LE-00)

- Spike: the app reached the offers page on the local API with the development sign-in (screenshot `LE-00-desktop-on-local-api.png`); the start-up page must cover the 2–5 s the API needs.

## Definition of done (besides the common one)

- View-model tests for the first run and the error page; an integration test: app services start the real API, sign in locally, sync an offer.
- Checked on screen on Windows (screenshot in the Log).

## Notes

- Taken while LE-20 (also `claude`, another session) is in progress: the owner allowed this exception to "one task in progress per model" on 24.11.2026; the two tasks touch disjoint files.

## Log (author)

Commits 1062eb6, 5381de8, 9dc0897, a785a33, b359c8d on `feat/desktop-local-sign-in` (base `1cab9c3`).

**Done**
- **One source of truth (deferred from LE-07):** `Jmac.SharedKernel.Local.LocalDataPaths` (default data folder, `server/local-client.key`) and `LocalClientSecret` (Protect / Unprotect / TryReadBase64, DPAPI `CurrentUser` on Windows). The API (`LocalOptions`, `LocalClientSecretStore`), `DesktopPaths` (used by the desktop app and MCP), `LocalTokenProvider` and `HttpLocalApiProbe` use them; SharedKernel references `System.Security.Cryptography.ProtectedData` (Microsoft, MIT).
- **API (outside the task's file list, needed for "saved to the account"):** `PUT /api/v1/local/owner` (owner token only; client tokens 403) sets name, e-mail (optional, validated) and preferred language; `User.ChangeProfile`. Not anonymous, so `LocalNetworkTests` is unchanged.
- **Desktop Core:** `ILocalApi` (start/stop, log path), `StartupViewModel` (local edition: start the API → restore with the key → first-run page once, else offers; a failed start or a refused key shows the reason with Try again / Open the log; server builds keep sign-in), `FirstRunViewModel` (name pre-filled from the API — the OS user name —, e-mail, language; saves the owner, the UI language, the "first run done" flag), `IUserClient.UpdateOwnerAsync`, `INavigator.ShowFirstRunAsync`, `SettingsViewModel.CanChangeServer`. EN/PL texts.
- **Infrastructure:** `DesktopOptions.LocalEdition / LocalApiPort / LocalApiExecutable`; `LocalApiHost` + `LocalApiService` registered for the local edition (`NoLocalApi` otherwise); `AuthService` offers no Microsoft sign-in in the local edition; `AuthService.Local` already existed (LE-15: secret → 12 h token, refreshed a minute before expiry, retried on 401).
- **App:** start-up page first (the API's 2–5 s), first-run page, sign-in page only for server builds; `appsettings.json` `localEdition: true` → API and web address `http://127.0.0.1:<port>/` (a saved server address is ignored), the server address field hidden, `connection.json` points at the local API without a Microsoft registration; closing the window stops the API (Job Object as the fallback).
- **Decisions / deviations:** `localEdition` is a build setting (`appsettings.json`), true in this repository, so Debug builds are local too; for development `JMAC_LOCAL_API_EXE` points at a built `Jmac.Api.dll` (no `api/` folder next to a dev build — LE-20 adds it) and `JMAC_DATA_DIR` at another data folder (used for the screen check so the owner's real data folder was not touched). The language picked on the first-run page applies from the next start (as in Settings).

**Tests:** `LocalClientSecretTests` (unit), `LocalOwnerTests` (API: sets profile shown by `/me` and the next token; invalid name/e-mail/language 400; browser token 403), `StartupViewModelTests` (6) and `FirstRunViewModelTests` (5), `LocalEditionStartTests` (integration: the app's own services start the real API on a free port, sign in with the key, save the owner, create and sync an offer, stop — the API process is gone).

**Checked on screen (Windows):** the Release app with a temporary data folder showed the start-up page, then the first-run page (name pre-filled, Polish), `LE-13-first-run.png`; closing the window stopped the API (process gone, port 47820 free). Not checked on screen: the error page and saving the form (covered by the view-model tests).

**Sabotage** (each reverted, build green after)
1. First-run check never true → `The_first_start_of_the_local_edition_opens_the_first_run_page` and `A_failed_start_shows_the_error…` fail.
2. `PUT /local/owner` for any token → `A_browser_token_cannot_change_the_owner` fails.
3. `LocalClientSecret.TryReadBase64` without unprotecting → `A_protected_secret_reads_back_as_base64` fails.

**Local checks:** `dotnet format --verify-no-changes` (root and desktop solution) OK; `dotnet build -c Release` and the desktop solution OK; `dotnet test -c Release --max-parallel-test-modules 3` 929 total, 926 passed, 3 skipped (live AI); `pnpm turbo run build test lint` 15/15.

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (gemini)

Reviewed commits `1062eb6..b359c8d` (`git diff 1cab9c3..HEAD`) in `C:\dev\jmac-wt\LE-13`.

**Checks**
- Hygiene: clean (no plan/agent/task-ID mentions or AI attribution in diff or commits).
- Scope & rules:
  - `LocalDataPaths` and `LocalClientSecret` (DPAPI `CurrentUser` on Windows) extracted cleanly into `Jmac.SharedKernel.Local` and reused by API, desktop, and MCP.
  - `PUT /api/v1/local/owner` is guarded by `LocalNetwork.OwnerOnlyPolicy` (owner token only; client/browser tokens get 403), validates name/email/language, and leaves `LocalNetworkTests` anonymous allowlist unchanged.
  - `StartupViewModel` and `FirstRunViewModel` cover startup wait, error state (Try again / Open the log), one-time first-run profile setup, and server-build fallback; `MauiProgram` hides server URL and Microsoft sign-in in local edition and points `connection.json` at the local API; `App.xaml.cs` stops the local API on `window.Destroying`.
- Local verification:
  - `dotnet format --verify-no-changes` OK
  - `dotnet build -c Release` OK (0 warnings, 0 errors); `dotnet build src/desktop/Jmac.Desktop/Jmac.Desktop.csproj -c Release` OK (0 warnings, 0 errors)
  - `Jmac.SharedKernel.Tests`: 72/72 passed
  - `Jmac.ArchitectureTests`: 14/14 passed
  - `Jmac.Desktop.Core.Tests`: 257/257 passed
  - `Jmac.Api.IntegrationTests` (`LocalOwnerTests|LocalNetworkTests`): 22/22 passed
  - `Jmac.Desktop.Infrastructure.IntegrationTests` (`LocalEditionStartTests`): 1/1 passed (real local API started, signed in, synced offer, stopped cleanly)
  - `pnpm turbo run build test lint`: 15/15 passed
- Sabotage repeated: relaxed `.RequireAuthorization(LocalNetwork.OwnerOnlyPolicy)` to `.RequireAuthorization()` in `src/backend/Jmac.Api/Local/LocalOwner.cs:23` → `LocalOwnerTests.A_browser_token_cannot_change_the_owner` failed (`Expected: Forbidden, Actual: NoContent`); restored with `git checkout` and verified clean worktree.

**Findings**
- None (`important`: 0, `nit`: 0).

**Verdict:** `done` — ready for merge.
