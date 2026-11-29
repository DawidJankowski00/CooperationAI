---
id: LE-05
title: Database backups before migrations and daily
status: done
author: gemini
reviewer: claude
depends_on: [LE-01]
blocked_by: []
branch: feat/local-database-backups
worktree: C:\dev\jmac-wt\LE-05
files: [src/backend/Jmac.Infrastructure/Persistence/DatabaseInitializer.cs, src/backend/Jmac.Infrastructure/Persistence/*Backup*, src/backend/Jmac.Api/Local/**]
estimate: 0.5d
round: 1
merged: c6e03ef
blocked_reason:
---

# LE-05 — Database backups before migrations and daily

Plan: [06-local-edition.md](../06-local-edition.md) §3.1, AGENTS.md rule 11. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

The user never loses the database to a migration or a bad day.

## Scope

- Before applying pending migrations: `VACUUM INTO server/backups/jmac-pre-<migration>-<utc>.db`.
- At start, a backup when the newest is older than 24 h; keep the newest 7 daily ones (pre-migration ones are kept 30 days).
- `GET /api/v1/local/backups` (list) and `POST /api/v1/local/backups` (now), local-owner token only. Restore is done by the desktop app while the API is stopped (LE-14).

## Definition of done (besides the common one)

- Tests: a pending migration creates a backup that opens and holds the data; retention keeps exactly 7; a failed backup stops the migration with a clear error.

## Log (author)

Implemented on branch `feat/local-database-backups` (`191054c`):

- **SQLite backup service** (`src/backend/Jmac.Infrastructure/Persistence/DatabaseBackupService.cs`):
  - Uses parameterized `VACUUM INTO @target` to a temporary file inside `backups/` next to the SQLite database file (or `Database:BackupsDirectory` when configured), then atomically moves it into place and cleans up any incomplete temp file on failure.
  - Pre-migration backups: `jmac-pre-<migration>-<yyyyMMdd-HHmmss>Z.db` (kept for 30 days).
  - Daily / on-demand backups: `jmac-<yyyyMMdd-HHmmss>.db` (retention keeps the newest 7 daily backups).
  - `EnsureDailyBackupAsync` runs a daily backup on startup only when the newest daily backup is missing or at least 24 h old.
  - Serializes backup/retention operations with `SemaphoreSlim`.
- **Pre-migration hook & ReadOnly pragma fix**:
  - Updated `DatabaseInitializer.InitializeAsync` to detect existing non-empty SQLite databases with pending migrations across all registered module contexts and create a pre-migration backup before touching the schema; any failure throws `DatabaseBackupException` with a clear message and aborts the migration.
  - Fixed `SqlitePragmaInterceptor` (`RowVersionInterceptor.cs`) to skip `PRAGMA journal_mode=WAL;` on `SqliteOpenMode.ReadOnly` connections (EF Core opens a read-only connection inside `SqliteDatabaseCreator.Exists()` during `GetPendingMigrationsAsync()`).
- **Local API startup & endpoints** (`src/backend/Jmac.Api/Local/LocalDatabaseBackups.cs`, `Program.cs`):
  - Runs `EnsureDailyBackupAsync` at local-mode startup.
  - Added `GET /api/v1/local/backups` and `POST /api/v1/local/backups` guarded by `LocalNetwork.OwnerOnlyPolicy`.
- **Tests** (`tests/Jmac.Api.IntegrationTests/LocalDatabaseBackupTests.cs`):
  - 4 integration tests covering: pre-migration backup opening cleanly with pre-migration data before applying pending migrations; failed backup aborting migration with `DatabaseBackupException` and leaving schema untouched; 24 h daily cadence + retention of exactly 7 daily backups and 30-day expiry of pre-migration backups; `GET`/`POST /api/v1/local/backups` owner-only auth and snapshot integrity.
- **Sabotage proofs**:
  1. Disabled the pre-migration backup call in `DatabaseInitializer.InitializeAsync` → `Pending_migration_creates_a_pre_migration_backup_that_opens_and_holds_existing_data` and `Failed_backup_stops_pending_migration_with_a_clear_error` failed.
  2. Disabled the 7-backup daily retention skip in `DatabaseBackupService.ApplyRetention` → `Daily_backup_runs_when_older_than_24h_and_retention_keeps_7_daily_and_30_days_of_pre_migration` failed (`Expected: 7, Actual: 10`).
  Restored both; all tests pass.
- **Local checks**:
  - `dotnet format --verify-no-changes`: passed
  - `dotnet build -c Release`: passed (0 warnings, 0 errors)
  - `dotnet test -c Release --no-build --max-parallel-test-modules 2`: 6/7 test projects passed completely (865 passed, 3 skipped: `Jmac.Api.IntegrationTests`, `Jmac.Mcp.IntegrationTests`, `Jmac.Desktop.Infrastructure.IntegrationTests`, `Jmac.Desktop.Core.Tests`, `Jmac.SharedKernel.Tests`, `Jmac.ArchitectureTests`); `Jmac.PdfRenderer.IntegrationTests` failed 5 tests due to the known Playwright Chromium shell limitation.
  - `pnpm turbo run build test lint`: 15/15 tasks passed

### Repair round 1 (`fb176a0`)

- **Finding 1 (important) — fixed in `fb176a0`**: added `LocalDatabaseBackups.TryEnsureDailyBackupAtStartupAsync` (called from `Program.cs:147`) which catches `DatabaseBackupException`, logs a warning (`LogDailyStartupBackupFailed`), and lets the API start normally while pre-migration backups in `DatabaseInitializer` still abort migrations on failure. Added integration test `Failed_daily_backup_at_startup_logs_warning_and_still_starts_the_api` (`LocalDatabaseBackupTests.cs`).
  - **Sabotage proof**: rethrowing `DatabaseBackupException` inside `TryEnsureDailyBackupAtStartupAsync` failed `Failed_daily_backup_at_startup_logs_warning_and_still_starts_the_api` with `DatabaseBackupException`. Restored, green.
- **Finding 2 (nit) — fixed in `fb176a0`**: updated the OpenAPI summary on `POST /api/v1/local/backups` to note that on-demand backups share the 7-backup daily retention.
- **Finding 3 (nit) — declined**: keeping the startup daily backup synchronous for now as noted in the review; can move to background later if database sizes warrant it.
- **Checks after repair**: `dotnet format --verify-no-changes` OK, `dotnet build -c Release` OK (0 warnings, 0 errors), `Jmac.Api.IntegrationTests` 286/287 passed (1 skipped live Gemini test), `pnpm turbo run build test lint` 15/15 passed.

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (claude)

Reviewed `191054c` (`git diff main...HEAD`, base `bc7a87d`). `dotnet format --verify-no-changes` OK, `dotnet build -c Release` OK (0 warnings), `Jmac.Api.IntegrationTests` 285 passed / 1 skipped (live Gemini).

Sabotage: the pre-migration backup failure swallowed in `DatabaseInitializer` (caught and logged, migration continues) → `Failed_backup_stops_pending_migration_with_a_clear_error` fails. Restored, green.

**1. important — a failed daily backup stops the API from starting.** `Program.cs:147` awaits `EnsureDailyBackupAsync` without a guard, and `RunVacuumBackupAsync` turns every failure into `DatabaseBackupException`. Scenario: the disk is full, the `backups` folder is read-only or locked by antivirus/OneDrive → the API exits at start, the desktop app (LE-12) restarts it 3 times and reports a crash loop; the user cannot open their data because an *optional* backup failed. The pre-migration backup must block (it protects a schema change); the daily one must not. Catch `DatabaseBackupException` at the start-up call (log a warning, start normally) and add a test: a daily backup that cannot be written (e.g. `Database:BackupsDirectory` pointing at a file) → the API still answers `/health/ready` and the failure is logged. Sabotage in the Log.

**2. nit — on-demand backups evict daily ones.** `POST /api/v1/local/backups` creates a `Daily` backup (`LocalDatabaseBackups.cs:34`), so 7 clicks of "back up now" delete every automatic daily backup. A separate kind (`Manual`, own retention) or a note in the endpoint summary.

**3. nit — the daily backup runs synchronously before Kestrel starts** (`Program.cs:147`). Fine for small databases; with a large file it eats into the 20 s start-up timeout of LE-12. Consider running it after start (background) — not required now.

Verdict: **repair** (finding 1).

## Review round 2 (claude)

Checked repair `fb176a0` (`git diff 191054c..HEAD`). `dotnet format --verify-no-changes` OK, build OK, `LocalDatabaseBackupTests` 5/5.

1. **important (daily backup blocks the start)** — fixed. The new test goes through the real start-up (`Program.cs`) with the backups folder pointing at a file. Sabotage of the fix: `Program.cs` calling `EnsureDailyBackupAsync` directly again → `Failed_daily_backup_at_startup_logs_warning_and_still_starts_the_api` fails. Restored, green. Pre-migration backups still abort the migration.
2. **nit (manual backups share the daily retention)** — documented in the endpoint summary. Accepted.
3. **nit (synchronous start-up backup)** — declined, accepted.

Verdict: **done**.
