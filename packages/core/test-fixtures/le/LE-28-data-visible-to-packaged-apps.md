---
id: LE-28
title: The MCP server started by a packaged app (Claude) uses the same data as the desktop app
status: done
author: claude
reviewer: gemini
depends_on: [LE-27]
blocked_by: []
branch: feat/data-folder-outside-appdata
worktree: C:\dev\jmac-wt\LE-28
files: [src/backend/Jmac.SharedKernel/Local/**, src/desktop/**, src/mcp/**, tests/**, docs/desktop/user-guide.md, docs/setup/desktop-release.md]
estimate: 1.5d
round: 0
merged: 97cb8aa
blocked_reason: 
---

# LE-28 — The MCP server started by a packaged app (Claude) uses the same data as the desktop app

Plan: [06-local-edition.md](../06-local-edition.md) §3.1, §9, §11 Q7. Common definition of done: [README](README.md#common-definition-of-done-every-task).

Found on the owner's computer with the installed 0.3.0 (25.11.2026): Claude answered with 3 old offers.

## What was found

- The Claude desktop app is a packaged (MSIX) app (`Claude_pzs8sxrjxfjjc`). Windows redirects what its processes write under `AppData` into the package's private folder, and the private file then hides the real one for them. `Jmac.Mcp.exe` started by Claude is such a process.
- The path of the real data folder, opened from inside Claude, resolves (`GetFinalPathNameByHandle`) to `%LocalAppData%\Packages\Claude_pzs8sxrjxfjjc\LocalCache\Local\Jmac.Desktop\Jmac.Desktop\Data\jmac.db` — a private copy from 22.11.2026 with 3 offers. `jmac.db-wal` and the MCP logs are private too. `server\jmac.db`, `connection.json` and `mcp\Jmac.Mcp.exe` resolve to the real files. The API's database (`server\jmac.db`) had 31 offers and 20 CVs.
- Consequences: reads are stale and changes saved by Claude stay in the private copy's outbox. Deleting the private copy is expected not to help (not tried): the MCP server writes on every call (call log, WAL).
- Builds, tests and file listings run by an agent inside the Claude app see the same redirected `AppData`. A before/after listing of the data folder made there (LE-24…LE-27) does not prove that the real folder is unchanged, nor that the stray `server/keys` were in it: `key-50444d0e….xml` was in the private copy.

## Goal

The MCP server reads and changes the same data as the desktop app, whichever program starts it: a terminal, an IDE or a packaged app.

## Scope

Owner decision (plan 06 §11 Q7, 25.11.2026): **A**. B is kept only as the rejected alternative.

- **A (chosen): the default data folder moves out of `AppData`** on Windows (for example `%UserProfile%\JustMakeAwsomeCv`), in `LocalDataPaths.DefaultDataDirectory()`, which the API, the desktop app and the MCP server already share.
  - One-time migration at the desktop app's start, before the API starts: copy, verify, then use the new folder; the old one stays as a backup until the owner removes it. It must survive being interrupted, and never run against an old folder seen through a redirected `AppData` (only the desktop app migrates, never the MCP server).
  - DPAPI-protected keys (`local-client.key`, `token-signing.key`, the key ring) keep working after the move (same Windows user).
  - The MCP path changes: the copied command and the `.mcpb` use the new one, and the user guide says to connect Claude again. The old `mcp\Jmac.Mcp.exe` must not go on answering with old data.
- **B (rejected): the MCP server keeps no data under `AppData`** and reads and writes only through the local API. No migration of user data, but the MCP server then needs the app running, loses its offline copy (plan 06 §9), and still has to read `local-client.key` (works today through the redirection because nothing inside Claude writes it).

Also in scope:

- The MCP server detects that its data folder is redirected (final path of the opened database differs from the requested one) and its tools answer with what to do instead of old data.
- `ClaudeConnection` passes `--data-dir` when the desktop app runs with `JMAC_DATA_DIR`; today the copied command has no arguments, so the server would use the default folder.

Out of scope: the 404 of `POST /api/v1/local/tickets` without a body in 0.3.0 (LE-29).

## Definition of done (besides the common one)

- Integration tests with real files: the migration (normal, interrupted, already migrated, nothing to migrate); the API, the desktop app and the MCP server resolve the same folder; the redirection check refuses with the hint. Sabotage of each in the Log.
- Manual check by the owner: an offer added in the installed app shows up in Claude's desktop app (Code tab), and a note added by Claude shows up in the app. An agent running inside Claude cannot verify this from its own file listings.
- Data folder paths in plan 06 §3.1, the ADR list, the user guide and the release guide match.

## Log (author)

- Commit `fd3a7d0` on `feat/data-folder-outside-appdata`.
- **Measured first** (from a process started by Claude): `GetCurrentPackageFullName` answers 15700 (no package) although a new file in `%LocalAppData%` really lands in `Packages\Claude_…\LocalCache\Local`; a file in `%UserProfile%` and in `%TEMP%` is not redirected. So package identity cannot be used; `RedirectedFiles.IsRedirected` writes a delete-on-close probe and looks at its real path.
- **Data folder:** `LocalDataPaths.DefaultDataDirectory()` is `%UserProfile%\JustMakeAwsomeCv` on Windows, `LegacyDataDirectory()` the earlier one. `DataFolder.Prepare()` runs first in `MauiProgram` (not with `JMAC_DATA_DIR`): under a lock file; databases must be unused (exclusive open), then copied with the SQLite backup API under `BEGIN IMMEDIATE` and `integrity_check`; other files copied and compared by SHA-256; a marker file; one rename into place; the earlier folder renamed to `Data.moved` (if it cannot be, its `mcp\Jmac.Mcp.exe` is set aside and the rename is tried at the next start). Not copied: `mcp`, `extension` (installed again), lock files. Any failure → the earlier folder stays in use (`Waiting`), logged.
- **Decisions:** data in both folders without the marker keeps the earlier folder (a database made in the new one by hand must not hide the user's); a non-empty new folder is never mixed with the data; a redirected earlier folder is never moved. `DesktopPaths.CurrentDataDirectory()` (no moving) is used by the MCP server, the update hook and `McpServerSetup`.
- **MCP server:** a redirected folder is neither opened nor logged to; every tool says what to do. `--data-dir` goes into the copied command and the `.mcpb` only when the server would not find the folder by itself.
- **Not covered:** the server inside a `.mcpb` installed from 0.3.0 is Claude's own copy and keeps its old behaviour until it is removed (user guide). The unpacked extension gets a new path, so Chrome gives it a new id: load and pair again (user guide). The built app was not started without `JMAC_DATA_DIR` here: it would have worked on the owner's data seen through Claude.
- **Sabotage** (each compiled, then restored; failing tests of `DataFolderTests` unless named):
  - S1 in-use check opens shared → `Data_in_use_is_not_moved_until_the_program_ends`
  - S2 no marker rule and no empty-folder check → `Data_in_both_folders_without_a_move_keeps_the_earlier_one` (`A_folder_with_something_else…` still passes: the non-recursive delete is a second wall)
  - S3 redirected folder moved → `A_private_copy_of_the_earlier_folder_is_never_moved`
  - S4 plain copy of the database file → `Moves_the_databases…`, `Leftovers…`, `Two_starts…` (the row in the write-ahead log is lost)
  - S5 a failed move uses the new folder → `An_interrupted_move…` (3), `A_damaged_database…`, `Data_in_use…`
  - S6 the probe's name instead of its real path → `A_folder_whose_files_are_really_in_a_packages_private_folder_is_redirected`
  - S7 the earlier server is not set aside → `When_the_earlier_folder_cannot_be_set_aside_its_mcp_server_is`
  - S8 no redirection check in the MCP server → `ServerProcessTests.A_packaged_apps_private_copy_of_the_data_is_refused_and_not_touched`
  - S9 the folder always in Claude's settings → `McpServerSetupTests.The_usual_data_folder_is_not_written_into_claudes_settings`
  - S10 no lock between two starts → `Two_starts_at_once_move_the_data_once`
  - S11 leftovers of a killed move kept → `Leftovers_of_a_move_that_was_killed_are_not_used`
  - S12 a finished move not recognised → `A_move_killed_before…`, `When_the_earlier_folder_cannot_be_set_aside…`
  - S13 the command without the folder → `ClaudeSettingsTests.The_command_passes_the_data_folder…`
- **End to end:** `LocalEditionStartTests.The_account_keys_and_offers_are_there_after_the_data_folder_moved` (real API process: offer before the move; after it the same owner signs in with the moved key and the offer comes from the API again).
- **Local checks:** `dotnet format` (both solutions) OK; Release builds OK (0 warnings); `dotnet test` 942 passed / 0 failed / 3 skipped; `pnpm turbo run build test lint` 15/15; `pnpm format:check` OK; no folder was made in the profile.
- **For the owner after installing:** the manual check of the definition of done, on a real Claude session.

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (gemini)

Reviewed `fd3a7d0` (`git diff main...HEAD`, 20 files, clean merge with `main` via `git merge-tree --write-tree`, zero hygiene/attribution issues).

- **Local checks**: `dotnet format --verify-no-changes` (both `JustMakeAwsomeCv.slnx` and `Jmac.Desktop.slnx`) OK; `dotnet build -c Release` (both solutions) 0 warnings, 0 errors; `dotnet test -c Release --no-build --max-parallel-test-modules 3` all 6 test assemblies passed; `pnpm turbo run build test lint` 15/15 passed.
- **Rules & DoD verified**:
  - `LocalDataPaths.DefaultDataDirectory()` moves to `%UserProfile%\JustMakeAwsomeCv` on Windows and is shared by the API, desktop app, and MCP server; plan 06 §3.1, ADR 0052 in `00-main-plan.md`, `docs/desktop/user-guide.md`, `docs/extension/user-guide.md`, and `docs/setup/desktop-release.md` all match.
  - `DataFolder.Prepare()` safely validates exclusive access (`RequireUnused`), snapshots SQLite databases via `BackupDatabase` under `BEGIN IMMEDIATE` + `PRAGMA integrity_check`, hashes plain files with SHA-256, writes a marker, renames staging atomically, and retires the legacy folder to `Data.moved` (or sets aside `mcp/Jmac.Mcp.exe` if locked).
  - `RedirectedFiles.IsRedirected` uses a delete-on-close probe + `GetFinalPathNameByHandleW` to detect MSIX `LocalCache` redirection without relying on package identity; MCP refuses redirected folders before opening/logging and returns an actionable error.
  - `ClaudeConnection.CodeCommand` and `.mcpb` pass `--data-dir` only when the data folder differs from the default.
- **Sabotage repeated (S3)**: replaced `if (IsRedirected(legacy))` with `if (string.IsNullOrEmpty(legacy))` in `DataFolder.cs:78` → `DataFolderTests.A_private_copy_of_the_earlier_folder_is_never_moved` failed (`Expected: Waiting, Actual: Current`, exit code 2); restored via `git checkout --`, test passed, worktree clean.

**1. nit — `api.lock` not listed in `LockFiles`.** `src/desktop/Jmac.Desktop.Infrastructure/Data/DataFolder.cs:45` skips `write.lock`, `sync.lock`, `keys.lock`, leaving a stale `server/api.lock` to be copied into the new folder. Harmless (0 bytes, and a running API is already blocked by `RequireUnused` on `server/jmac.db`), just slightly tidier to include `"api.lock"` as well.

Verdict: **done** (no `important` findings). Manual check by the owner remains after installing the new release.

Post-merge (owner's merge, claude): one full check on `main` `82e5754` with LE-28 and LE-29 — format, both Release builds, pnpm 15/15, 958 passed / 0 failed / 3 skipped. The conflict in `LocalEditionStartTests.cs` was resolved by keeping both tests.
