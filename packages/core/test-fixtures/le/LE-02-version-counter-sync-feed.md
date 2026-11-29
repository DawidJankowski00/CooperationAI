---
id: LE-02
title: Row version counter and the sync feed on SQLite
status: done
author: claude
reviewer: gemini
depends_on: [LE-01]
blocked_by: []
branch: feat/sqlite-sync-hardening
worktree: C:\dev\jmac-wt\LE-02
files: [src/backend/Jmac.Infrastructure/Persistence/ModuleDbContext.cs, src/backend/Jmac.Infrastructure/Persistence/*Version*, src/backend/Jmac.Modules.Sync/**, tests/Jmac.Api.IntegrationTests/Sync*]
estimate: 1d
round: 0
merged: 303c748
blocked_reason:
---

# LE-02 — Row version counter and the sync feed on SQLite

Plan: [06-local-edition.md](../06-local-edition.md) §4 (row version), ADR 0046. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

ETags and `GET /sync/changes` work on SQLite exactly as on SQL Server: versions grow monotonically, a stale ETag gives 412, and the feed never skips a row.

## Scope

- One-row `sync_Version` counter (Sync module migration); a `SaveChanges` interceptor opens the write with `BEGIN IMMEDIATE`, increments the counter once per changed entity and stamps `RowVersion` (plain concurrency token).
- `GetCommittedRowVersionAsync` returns the committed counter value.
- ETag format unchanged (clients untouched).
- Tests skipped with `"LE-02"` un-skipped.

## From the spike (LE-00)

- `ExecuteUpdate` bypasses the interceptor: CV `IsMaster` (`CvEndpoints`), CV version `PdfBlobKey`, user `LastSeenAt`. Each must bump the row version explicitly (or be rewritten as tracked updates), with a test that the ETag changes.
- `CvPdfEndpointTests.Prints_a_version_once_and_hands_out_links_to_the_kept_pdf` failed once on SQLite in the LE-00 review (the PDF printed twice: Expected 1, Actual 2). The "record the key once" step is an `ExecuteUpdate` with a condition; check it holds under SQLite's locking and fix it with the other `ExecuteUpdate` cases.
- Rewrite `SyncEndpointTests.Token_does_not_pass_rows_of_uncommitted_transactions` for SQLite: an open write transaction on a second connection, the feed must not move past it.

## Definition of done (besides the common one)

- Tests: parallel writers through two contexts never get the same version; a stale `If-Match` gives 412; a row written while a feed page is read appears on the next page (no skip); the FsCheck convergence property and the two-desktop integration tests pass against the SQLite API.
- Sabotage: stamping outside the transaction (or not incrementing) makes a test fail.

## Notes

- **From LE-01 (already on its branch):** the `sync_Version` counter, `RowVersionInterceptor` (stamps `RowVersion` as `long` in the save transaction; a deferred transaction, not `BEGIN IMMEDIATE` — check the locking) and `GetCommittedRowVersionAsync` = counter value are done. What is left here is hardening: the `ExecuteUpdate` bumps, the PDF "record once" race, the rewritten uncommitted-transaction test (removed in LE-01, not skipped) and property tests of the feed.

## Log (author)

Commits 959a9f9 and a4069ff on `feat/sqlite-sync-hardening` (base `078a437`).

**Done**
- `RowVersions` (`Jmac.Infrastructure/Persistence/RowVersions.cs`): `ReserveAsync` raises the `sync_Version` counter inside the current transaction (the interceptor now uses it too); `ExecuteUpdateWithNewVersionAsync` updates at most one row and sets its `RowVersion` in the same transaction (its own or the caller's), refusing more than one row (several rows need distinct versions for feed paging).
- **Locking:** Microsoft.Data.Sqlite begins every transaction with `BEGIN IMMEDIATE` (deferred only for `ReadUncommitted`), so the interceptor's and callers' EF transactions take the write lock before the counter is read — no extra code needed; documented in the interceptor. Proven by `A_transaction_takes_the_write_lock_when_it_begins` (a4069ff): another connection gets SQLITE_BUSY while an EF transaction is open; with a deferred transaction (`ReadUncommitted`) in the test it fails. "Stamping outside the transaction" cannot happen on SQLite: a second connection would wait on the write lock.
- `ExecuteUpdate` cases: CV version `PdfBlobKey`, user `LastSeenAt`, idempotency completion and local client `LastSeenAt` use the helper; clearing previous main CVs and sign-out-everywhere (several rows) load and save instead (two saves in one transaction for the main CV, so the filtered unique index never sees two; a concurrency conflict also answers 409).
- Architecture test `RowVersionGuardTests`: no bare `ExecuteUpdate` in `src` outside the helper.
- PDF "record once": the conditional update now runs in an immediate transaction; `CvPdfEndpointTests` passed 10/10 consecutive runs (the LE-00 flake did not reproduce).
- Tests `SyncRowVersionTests`: parallel writers through two contexts (2 × 40 transactions) never share a version and each sees them growing; a row written while the feed is paged appears exactly once on a later page, in version order; the feed token does not pass an open transaction's row (rewritten for SQLite with a second context and `BeginTransaction`); switching the main CV gives the previous one a new ETag (stale `If-Match` → 412); recording a PDF raises the version row's `RowVersion`; the helper changes one row, does nothing (and does not raise the counter) for none, and refuses several. Stale `If-Match` → 412 for CVs and offers is also covered by the existing tests; the FsCheck convergence property (`OfferSyncPropertyTests`) and the desktop sync tests (`ApiClientTests`) pass against the SQLite API.

**Sabotage** (each reverted, build green after)
1. Counter raised by `count - 1` → `Parallel_writers…`, `Token_does_not_pass_rows_of_uncommitted_transactions`, `SyncEndpointTests.Changes_feed_returns_new_changed_and_deleted_rows_once` and `…Reminders_reach_offline_clients…` fail.
2. Helper without `SetProperty(RowVersion)` → `Recording_the_pdf…` and `Bulk_update_with_a_new_version…` fail.
3. Main-CV switch back to a bare `ExecuteUpdate` → `Switching_the_main_cv_gives_the_previous_one_a_new_etag` and `RowVersionGuardTests` fail.

**Local checks:** `dotnet format --verify-no-changes` OK; `dotnet build -c Release` and the desktop solution 0 warnings / 0 errors; `dotnet test -c Release --max-parallel-test-modules 3` 891 total, 888 passed, 3 skipped (live AI); `pnpm turbo run build test lint` 15/15.

**After the merge:** `Bulk_update_with_a_new_version_changes_one_row_only` failed once in the full run on main (another test raised the global counter between two reads). Fixed in 67a39ed: the counter is read inside one transaction holding the write lock; the sabotage "reserve a version even when no row matches" still fails it.

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (gemini)

Reviewed `959a9f9` and `a4069ff` (`git diff main...HEAD`, base `078a437`). Hygiene check clean (no plan, agent, task-ID or AI mentions in diff or commit messages; no remaining `LE-02` test skips).

- **Local checks**:
  - `dotnet format --verify-no-changes`: OK
  - `dotnet build -c Release`: OK (0 warnings, 0 errors)
  - `Jmac.ArchitectureTests`: 14/14 passed (including `RowVersionGuardTests`)
  - `Jmac.Api.IntegrationTests`: 300/301 passed (1 skipped live Gemini evaluation)
  - `Jmac.Desktop.Infrastructure.IntegrationTests`: 152/153 passed (1 skipped live Claude CLI test)
  - `pnpm turbo run build test lint`: 15/15 passed
- **Sabotage repeated**: removed `set.SetProperty(entity => entity.RowVersion, version)` from `RowVersions.ExecuteUpdateWithNewVersionAsync` (`src/backend/Jmac.Infrastructure/Persistence/RowVersions.cs:75`) → `SyncRowVersionTests.Bulk_update_with_a_new_version_changes_one_row_only` and `Recording_the_pdf_of_a_version_gives_the_version_a_new_row_version` both failed as expected. Restored cleanly (`git status --short` empty).

No `important` findings.

Verdict: **done**.
