---
id: LE-14
title: Desktop: settings and tray for the local edition
status: done
author: gemini
reviewer: claude
depends_on: [LE-05, LE-09, LE-13]
blocked_by: []
branch: feat/desktop-local-settings-tray
worktree: C:\dev\jmac-wt\LE-14
files: [src/desktop/Jmac.Desktop.Core/ViewModels/Settings*, src/desktop/Jmac.Desktop/Views/Settings*, src/desktop/Jmac.Desktop/Platform/TrayIcon.cs, src/desktop/Jmac.Desktop.Core/Resources/**]
estimate: 1d
round: 1
merged: 04c1674
blocked_reason:
---

# LE-14 — Desktop: settings and tray for the local edition

Plan: [06-local-edition.md](../06-local-edition.md) §9 (desktop). Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

Everything the user needs to run the local edition is in Settings and the tray.

## Scope

- "Open web app" (ticket → default browser) in Settings and the tray menu.
- "Connect the browser extension": shows the code with its countdown; list of connected browsers/extensions with "Disconnect"; "Sign out everywhere".
- Data folder: open, back up now, restore a backup (stop the API, replace the database, start it again, confirm first).
- "Start with Windows" (HKCU Run, minimized to the tray), port (restarts the API).

## Definition of done (besides the common one)

- View-model tests; an integration test of restore against the real API; EN/PL texts; accessible names; checked on screen (screenshot in the Log).

## Notes

- **From LE-20 review:** `UpdateStartup.StopLocalApiIfUpdatePending()` / `StopLocalApiBeforeUninstall()` (`Platforms/Windows/Program.cs`) use the default port 47820 and the default data folder; pass the port setting added here (and `JMAC_DATA_DIR`) so the pre-update stop reaches the right API.

## Log (author)

<!-- what was done, decisions, sabotage proofs, local check results -->

Commit `4ca770f` on `feat/desktop-local-settings-tray` (base `47123cc`).

**Done**
- **Core (`LocalApi.cs`, `LocalAdmin.cs`, `SettingsViewModel.cs`, EN/PL resources):**
  - Extended `ILocalApi` with `Port`, `BaseAddress`, `ChangePortAsync(int, CancellationToken)`.
  - Added `ILocalAdminClient`, `ILocalDataManager`, `IWindowsAutoStart`, `IUserConfirmation`, `LocalPortSettings` (1024–65535), and `LocalWebAppUrl` (`signin#ticket=…`, `XXXX-XXXX` formatting).
  - Extended `SettingsViewModel` (implements `IDisposable` to cancel the pairing countdown on page close):
    - "Open web app" (`POST /api/v1/local/tickets` → default browser with `#ticket=…`).
    - "Connect the browser extension" (`POST /api/v1/local/pairing-codes` → formatted code, Copy button, live `PeriodicTimer` countdown + expiry); list of active connected browsers/extensions with per-row "Disconnect" (`DELETE /api/v1/local/clients/{id}`) and "Sign out everywhere" (`POST /api/v1/local/sign-out-everywhere`).
    - Data folder: show path, "Open data folder", "Back up now" (`POST /api/v1/local/backups`), backup picker (`GET /api/v1/local/backups`), "Restore selected backup" (requires confirmation via `IUserConfirmation` before stopping API / replacing DB).
    - "Start with Windows" (`HKCU\SOFTWARE\Microsoft\Windows\CurrentVersion\Run` with `--minimized`) and "Local server port" (validated 1024–65535, restarts API and persists on save; rolls back on failure).
  - Added full EN/PL translations in `Strings.resx` and `Strings.pl.resx`.
- **Infrastructure (`LocalApiHost.cs`, `LocalApiService.cs`, `LocalAdminClient.cs`, `LocalDataManager.cs`, `WindowsAutoStart.cs`, `DesktopInfrastructure.cs`):**
  - `LocalApiHost` supports `SetInitialPort` (applied at startup from saved `LocalPortSettings`) and `ChangePortAsync` (stops old port, starts new port, rolls back to previous port on failure); `LocalApiService.ChangePortAsync` updates `ApiEndpoint.BaseUrl` and `connection.json` for MCP.
  - `LocalAdminClient` wired via Refit + `JmacApiJsonContext` source-generated JSON metadata.
  - `LocalDataManager.RestoreBackupAsync` validates filename (no path traversal, `.db` only inside `server/backups/`) and SQLite 16-byte header, stops the local API, removes stale `-wal`/`-shm` sidecars, atomically replaces `server/jmac.db`, and restarts the local API.
  - `WindowsAutoStart` writes/removes `"<exe>" --minimized` under `HKCU\SOFTWARE\Microsoft\Windows\CurrentVersion\Run`.
- **MAUI UI (`SettingsPage.xaml/.cs`, `TrayIcon.cs`, `MauiServices.cs`, `MauiProgram.cs`, `App.xaml.cs`, `Platforms/Windows/Program.cs`):**
  - Added "Open web app" to the Windows tray menu (requests ticket and opens browser, falls back to local URL if API is not ready).
  - `--minimized` argument hides the window to the tray at startup; clicking the tray icon calls `AppWindow.Show()` + `Restore()` + `Activate()`.
  - Added Settings cards for "Web app and browser extension" and "Data folder and backups", port entry, and "Start with Windows" checkbox, with `SemanticProperties.Description` on all controls; hid `WebAddress` in local edition.

**Tests & Sabotage proofs** (each reverted, suite green after)
- `tests/Jmac.Desktop.Core.Tests/LocalSettingsViewModelTests.cs` (5 tests: open web app ticket URL, pairing code format/copy/countdown/expiry, client list/disconnect/sign-out-everywhere, backup + restore confirmation guard, Start with Windows + port validation/switch/rollback).
- `tests/Jmac.Desktop.Infrastructure.IntegrationTests/LocalBackupRestoreTests.cs` (2 tests: real `Jmac.Api` backup → new offer → offline restore → old offer kept & new offer gone, path traversal & non-SQLite rejection, ticket/pairing/clients/sign-out-everywhere round-trip, live port switch; Windows HKCU Run registry entry test on isolated test subkey).
  1. Skipped `if (!confirmed) return;` in `SettingsViewModel.RestoreBackupAsync` → `Backup_and_restore_require_confirmation_before_touching_the_database` failed (`Assert.Empty() Failure: Collection was not empty`).
  2. Lowered `LocalPortSettings.MinPort` from `1024` to `1` → `Saves_start_with_windows_and_restarts_api_on_port_change` failed (`Assert.NotNull() Failure: Value is null` for port 80).

**Checked on screen (Windows):** launched the Release desktop app with temporary `JMAC_DATA_DIR` and `JMAC_LOCAL_API_EXE`, navigated to Settings, generated a live pairing code (`HPNH-NYM7`, countdown `Ważny jeszcze 4:58`), verified the live daily backup populated in the picker (`jmac-20261124-222216.db`), captured `LE-14-settings.png`, and confirmed closing the window left 0 `Jmac.Api` processes.

**Local checks**
- `dotnet format --verify-no-changes` OK
- `dotnet build -c Release` and `Jmac.Desktop` (Release) OK (0 warnings, 0 errors)
- `pnpm turbo run build test lint` 15/15 passed
- `dotnet test -c Release --max-parallel-test-modules 3 --no-build`: 928 passed, 3 skipped (live AI / symlink), 5 failed in `Jmac.PdfRenderer.IntegrationTests` (Playwright Chromium shell not installed on this machine; unrelated to LE-14).

### Repair round 1 (gemini, 24.11.2026)

Commit `cab966a` on `feat/desktop-local-settings-tray` (merged `main` including LE-20).

1. **important (sync position ahead of restored database):** fixed in `cab966a` — added `LocalAccountData.ResetLocalCopyAsync` (clears offline offers, pending changes, cached PDFs and sync cursor under `SharedSyncLockAsync` while keeping the signed-in account, resetting both desktop and MCP since they share the desktop SQLite database). `LocalDataManager.RestoreBackupAsync` now calls `ResetLocalCopyAsync` and `OfferSync.SyncAsync` after the restored API starts. Extended `LocalBackupRestoreTests.Backup_and_restore_replaces_the_database_while_restarting_the_real_api`: syncs `before` + `after` (advancing cursor to `T`), restores older backup (`V0 < T`), creates `afterRestore` on the server (`V0 + 1 <= T`), syncs again, and asserts `IOfferStore` has `before` + `afterRestore` and not `after`.
   - **Sabotage proof:** skipped `accountData.ResetLocalCopyAsync` in `LocalDataManager.RestoreBackupAsync` → `Backup_and_restore_replaces_the_database_while_restarting_the_real_api` failed (`Assert.Contains()` missed `Post-Restore Role` while `After Backup Role` stayed in `IOfferStore`); restored, green.
2. **nit (pre-restore safety backup):** fixed in `cab966a` — `LocalDataManager.RestoreBackupAsync` creates a best-effort safety backup via `ILocalAdminClient.CreateBackupAsync` before stopping the API, and `local.data.restoreConfirm` (EN/PL) explains this to the user.
3. **nit (merge `main` and pass `JMAC_DATA_DIR` / saved port to `UpdateStartup`):** fixed in `cab966a` — merged `main` (LE-20), resolved `Platforms/Windows/Program.cs`, updated `UpdateStartup.CreateStop` to honor `JMAC_DATA_DIR` and the configured port from `SharedConnection.Read(dataDirectory)`, and updated `LocalApiUpdateStop` to prefer `_host?.BaseAddress` / `_host?.Port`.

**Checks after repair:** `dotnet format --verify-no-changes` OK; `dotnet build -c Release` and `Jmac.Desktop` (Release) 0 warnings / 0 errors; `Jmac.Desktop.Core.Tests` 262/262; `LocalBackupRestoreTests|LocalApiUpdateStopTests|LocalEditionStartTests` 8/8; `pnpm turbo run build test lint` 15/15.

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (claude)

Reviewed `4ca770f` (`git diff main...HEAD`, base `47123cc`). `dotnet format --verify-no-changes` OK, `dotnet build -c Release` and the desktop solution OK (0 warnings), `Jmac.Desktop.Core.Tests` 262/262, `Jmac.Desktop.Infrastructure.IntegrationTests` 155 passed / 1 skipped.

Checked: restore takes only a plain `.db` name inside `server/backups` (no traversal), checks the SQLite header, asks for confirmation, stops the API, removes the WAL/SHM sidecars and starts it again; the Run key holds only the quoted exe path and `--minimized` under HKCU; the port is limited to 1024–65535 and rolls back on failure; no secret is shown or logged.

Sabotage: the restore name and path checks removed (`LocalDataManager.ResolveBackupPath`) → `Backup_and_restore_replaces_the_database_while_restarting_the_real_api` fails. Restored, green.

**1. important — after a restore the clients' sync positions are ahead of the restored database.** `LocalDataManager.RestoreBackupAsync` (`LocalDataManager.cs:17`) and `SettingsViewModel.RestoreBackupAsync` (`SettingsViewModel.cs:615`) replace `server/jmac.db` and restart the API, but nothing resets the desktop's offline copy or its sync token (nor the MCP server's). Scenario: the desktop has synced to token T (the server's `sync_Version` = T); the user restores yesterday's backup (counter V0 < T). The desktop still lists today's offers that no longer exist on the server (edits to them fail), and every new change on the server gets a version in V0+1..T, which `GET /sync/changes?since=T` never returns — new offers saved from the web app or the extension do not reach the desktop until the counter passes T, and some never do. Needed: after a successful restore the desktop forgets its offline data and sync position and syncs from the start (keeping the account), and the MCP server's copy must not keep its old token either — e.g. a "restore epoch" in the feed token (a token from before the restore is refused, which makes both clients start over), or raising `sync_Version` above the pre-restore value plus a full resync. Add an integration test: sync, restore an older backup, create an offer on the server, sync again → the desktop's offers equal the server's (the restored ones plus the new one, nothing from after the backup).

**2. nit — no copy of the current database before it is replaced.** A mistaken restore (confirmed) loses everything since the chosen backup. A `jmac-pre-restore-<utc>.db` copy (the same `VACUUM INTO` the backup service uses, while the API is still running) would make the restore itself undoable; say so in the confirmation text.

**3. nit — the branch is behind main.** LE-20 (merged after this branch started) also changed `LocalApiHost.cs` (`AddLocalApiHost`) and `Platforms/Windows/Program.cs` (`UpdateStartup` hooks); merge `main` in during the repair, and pass the saved port (and `JMAC_DATA_DIR`) to `UpdateStartup.StopLocalApiIfUpdatePending` / `StopLocalApiBeforeUninstall` (the note under "Notes").

Verdict: **repair** (finding 1).

## Review round 2 (claude)

Checked repair `cab966a` (`git diff 4ca770f..HEAD`, includes the merge of `main` with LE-20). Format OK, `dotnet build -c Release` and the desktop solution OK (0 warnings), `Jmac.Desktop.Core.Tests` 262/262, `LocalBackupRestoreTests` + `LocalApiUpdateStopTests` + `LocalEditionStartTests` 8/8.

1. **important (sync position ahead after a restore)** — fixed: after the restored API starts, `LocalAccountData.ResetLocalCopyAsync` clears the offline copy and sync position (keeping the account) and a sync runs from the start; the MCP server uses the same desktop database in the data folder (`Jmac.Mcp/Program.cs:38–45`), so it is reset too. The extended real-API test covers sync → restore an older backup → new offer → sync. Sabotage of the fix: the reset skipped → `Backup_and_restore_replaces_the_database_while_restarting_the_real_api` fails. Restored, green. Changes still waiting to be sent are dropped by the reset — consistent with going back to a backup.
2. **nit (safety copy before restore)** — fixed: a backup of the current database is taken first (best effort), and the confirmation says so.
3. **nit (behind main, hooks' port and data folder)** — fixed: `main` merged; `UpdateStartup` reads `JMAC_DATA_DIR` and the port from `connection.json`.

Verdict: **done**.
