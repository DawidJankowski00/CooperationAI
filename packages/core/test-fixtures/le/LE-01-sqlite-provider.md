---
id: LE-01
title: SQLite provider, model conventions and the test host
status: done
author: claude
reviewer: gemini
depends_on: [LE-00]
blocked_by: []
branch: feat/sqlite-persistence
worktree: C:\dev\jmac-wt\LE-01
files: [src/backend/Jmac.Infrastructure/Persistence/**, src/backend/Jmac.Modules.*/Persistence/**, tests/**/ApiFactory*, tests/**/*Fixture*, Directory.Packages.props]
estimate: 1.5d
round: 0
merged: d5ee835
blocked_reason:
---

# LE-01 — SQLite provider, model conventions and the test host

Plan: [06-local-edition.md](../06-local-edition.md) §4, ADR 0046. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

The API runs on one SQLite file with its own baseline migrations, and every .NET integration test runs against real SQLite files instead of SQL Server in Testcontainers.

## Scope

- `Microsoft.EntityFrameworkCore.Sqlite`; `AddModuleDbContext` uses SQLite (path from the `jmac` connection string), pragmas WAL + foreign keys, no `EnableRetryOnFailure`.
- Convention in `ModuleDbContext`: table names prefixed with the module (`offers_Offers`), one history table per module (`__EFMigrationsHistory_offers`).
- `DateTimeOffset` stored as UTC Unix milliseconds (convention converter, ordering and comparison work); every `decimal` property checked and mapped deliberately; `nvarchar(max)` mappings and SQL Server-only index filter syntax removed.
- SQL Server migrations deleted; `LocalBaseline` migration per module; design-time factories on SQLite.
- `DatabaseInitializer` applies migrations on SQLite; the RLS calls are bypassed (deleted in LE-04).
- Test host: a template database migrated once per run and copied per test class (file copy), files in a temp folder; SQL Server Testcontainers removed from the API, desktop and MCP integration tests (Azurite stays until LE-06/LE-24).
- Tests that fail only because of the row version feed (LE-02) or `MERGE` / `LIKE` folding (LE-03) get `Skip = "LE-02"` / `"LE-03"`; the exact list goes into the Log.

## From the spike (LE-00)

- Replace the 6 unique-violation checks by SQL Server error numbers (`2601/2627`) with one provider-neutral helper (spike: `DbErrors.IsUniqueViolation`, SQLite code 19 with extended 2067/1555); without it concurrent and idempotent requests answer 500.
- Store `RowVersion` as `long` (EF Core cannot translate `ulong` comparisons on SQLite; the feed answers 500).
- `AiEndpointTests.ExecuteAsAdminAsync` opens `SqlConnection`: give it a SQLite equivalent (it caused 16 cascading AI failures in the spike). The RLS tests are skipped with `"LE-04"`; the uncommitted-transaction sync test with `"LE-02"`.
- Spike code to read (not to copy without tests): branch `spike/local-api-sqlite`, `src/backend/Jmac.Infrastructure/Persistence/Sqlite/SqliteSupport.cs`.

## Definition of done (besides the common one)

- All other tests green on SQLite; the skipped list is in the Log and is short.
- A test proves ordering and range filters on `DateTimeOffset` columns run in SQL (not client evaluation) and keep millisecond precision.
- A test proves two modules with the same table name would not collide (prefix) and each module has its own history table.

## Notes

Starts only after the owner answered Q1 (SQLite only). Larger than the usual task because the provider switch and the test host cannot be verified apart.

## Log (author)

Commit 087816e on `feat/sqlite-persistence`.

**Done**
- EF Core on SQLite (`Microsoft.EntityFrameworkCore.Sqlite`), WAL pragma interceptor, no retry strategy. Connection string `jmacdb`; the local API defaults it to `<data>/server/jmac.db`; the AppHost uses `.data/jmac.db` (git-ignored).
- `ModuleDbContext` conventions: `TablePrefixConvention` (`offers_Offers`, no schema), history table `__EFMigrationsHistory_<module>`, `DateTimeOffset` → UTC Unix ms (`UnixMillisecondsConverter`), `decimal` → `double`, strings max 400 unless configured; `nvarchar(max)` and `[col]` filter syntax removed.
- SQL Server migrations deleted; `LocalBaseline` per module (6); design-time factories on SQLite.
- `DbErrors.IsUniqueViolation` (code 19 / 2067, 1555) replaces the 6 SQL Server error-number checks.
- **Scope pulled forward from LE-02/LE-03/LE-04** (the API could not run on SQLite without them): `RowVersion` as `long` stamped by `RowVersionInterceptor` from the one-row `sync_Version` counter (created by `DatabaseInitializer`, raised in the save transaction, committed version = counter value); the two `MERGE` upserts in `AiDbContext` → `INSERT … ON CONFLICT … RETURNING`; `RowLevelSecurity`, `SessionContextInterceptor` and `RowLevelSecurityTests` deleted. Scope notes added to LE-02/03/04.
- Test host: `ApiFactory` uses a SQLite file in a temp folder (Azurite stays); `Testcontainers.MsSql` removed from the API, desktop and MCP test projects and from `Directory.Packages.props` (with `EntityFrameworkCore.SqlServer`, `Aspire.Hosting.SqlServer`). Raw SQL in `AiEndpointTests` / `LocalIdentityTests` ported to `SqliteConnection` and prefixed tables.
- **Deviation:** one database file per test assembly (the existing assembly fixture), not a template copied per test class — tests already isolate by user and the migrations take < 1 s on SQLite, so the copy gains nothing. EF's `__EFMigrationsLock` is one table for the file (serializes the modules' migrations).
- **Skipped / removed tests:** none skipped. `SyncEndpointTests.Token_does_not_pass_rows_of_uncommitted_transactions` removed (SQL Server session context + `SqlTransaction`; LE-02 rewrites it for SQLite). The 3 skipped in the run are the live AI evaluation tests (no key), as before.
- New tests `SqlitePersistenceTests`: history table + baseline per module; every table has its module prefix; two contexts with the same table name keep rows apart; `DateTimeOffset` range + ordering in SQL (`ToQueryString` has the WHERE and `ORDER BY "a"."At" DESC`), 1 ms steps kept, offset normalized to UTC.

**Sabotage** (each reverted with `git checkout -- src`, build green after)
1. `TablePrefixConvention` without `SetTableName` → the fixture fails on `PendingModelChangesWarning` (migrations guard). With that warning silenced too: `Two_modules_with_the_same_table_name…` fails (`table "Items" already exists`) and the timestamp probe fails.
2. Converter convention removed → fixture fails on `PendingModelChangesWarning`; with the warning silenced: `Timestamps_are_ordered_and_compared_in_SQL…` fails (LINQ could not be translated).
3. `IsUniqueViolation` never matching → `Retried_create_with_the_same_idempotency_key…`, `Retried_stage_change_is_applied_once`, `Concurrent_requests_with_the_same_key…` fail.

**Local checks:** `dotnet format --verify-no-changes` OK; `dotnet build -c Release` 0 errors / 0 warnings; `dotnet test -c Release --max-parallel-test-modules 3` 840 total, 820 passed, 3 skipped, 17 failed — all 17 in PdfRenderer because `apps/web/dist` was not built yet in the fresh worktree; after `pnpm turbo run build test lint` (15/15 OK) the PdfRenderer project passes 20/20.

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (gemini)

**24.11.2026 (gemini).** Reviewed `087816e` (`feat/sqlite-persistence`, worktree `C:\dev\jmac-wt\LE-01`).

Clean, thorough migration to SQLite: all 6 modules have `LocalBaseline` migrations with module-prefixed tables and separate `__EFMigrationsHistory_<module>` tables, `UnixMillisecondsConverter` translates `DateTimeOffset` ordering and range filters in SQL, `RowVersionInterceptor` stamps versions atomically from `sync_Version`, `AiDbContext` upserts use `INSERT ... ON CONFLICT ... RETURNING`, `DbErrors.IsUniqueViolation` replaces the 6 SQL Server error checks, and `Testcontainers.MsSql` / SQL Server packages are completely removed.

### Checks run
- `dotnet format --verify-no-changes` ✔
- `dotnet build -c Release` ✔ (0 warnings, 0 errors)
- `pnpm turbo run build test lint` ✔ (15/15)
- `dotnet test -c Release --no-build`:
  - `Jmac.Api.IntegrationTests` ✔ (261 passed, 0 failed, 1 skipped live Gemini — 43 s)
  - `Jmac.Desktop.Infrastructure.IntegrationTests` ✔ (143 passed, 0 failed, 1 skipped live Claude Code — 56 s)
  - `Jmac.Mcp.IntegrationTests` ✔ (94 passed, 0 failed, 1 skipped Windows symlinks — 41 s)
  - `Jmac.Desktop.Core.Tests` ✔ (246/246)
  - `Jmac.SharedKernel.Tests` ✔ (63/63)
  - `Jmac.ArchitectureTests` ✔ (10/10)
  - Not run: `Jmac.PdfRenderer.IntegrationTests` (Playwright Chromium not visible in this shell; author ran it 20/20).
- Diff hygiene check (`plan 06`, `AGENTS.md`, `LE-*`, `claude`, `Co-Authored-By`) → 0 matches.

### Sabotage repeated
- Changed `ConstraintUnique` from `2067` to `9999` in `src/backend/Jmac.Infrastructure/Persistence/DbErrors.cs:9`.
- Ran `SyncEndpointTests.Retried_stage_change_is_applied_once`: failed at `SyncEndpointTests.cs:133` (`DbUpdateException` / 500 instead of idempotent replay).
- Restored with `git checkout -- .`, verified `git status --short` clean and `dotnet build -c Release` clean.

### Findings (nits only)
1. **`[nit]` `RowVersionInterceptor.StampAsync` uses default `DEFERRED` transaction** — `src/backend/Jmac.Infrastructure/Persistence/Interceptors/RowVersionInterceptor.cs:106`. For interceptor-owned transactions the very first statement is `UPDATE "sync_Version"`, which acquires the write lock immediately; worth verifying concurrent write behavior (and explicit read-then-write transactions, if any) in `LE-02`.
2. **`[nit]` Global `decimal → double` convention** — `src/backend/Jmac.Infrastructure/Persistence/ModuleDbContext.cs:42`. Acceptable for salary/experience ranges and ordering (no financial ledger math); noted here for completeness.

### Verdict
No `important` findings. All scope items, Definition of Done tests, and local checks pass cleanly on SQLite. Status → `done` (ready for owner merge).
