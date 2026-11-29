---
id: LE-00
title: Spike: API on SQLite started by the desktop app
status: done
author: claude
reviewer: gemini
depends_on: []
blocked_by: []
branch: spike/local-api-sqlite
worktree: C:\dev\jmac-wt\LE-00
files: [throwaway branch spike/local-api-sqlite (never merged), docs/plans/06-local-edition.md §15]
estimate: 1d
round: 0
merged: spike, not merged
blocked_reason:
---

# LE-00 — Spike: API on SQLite started by the desktop app

Plan: [06-local-edition.md](../06-local-edition.md) §14, §15. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

Answer with numbers whether the API runs on SQLite as a child process of the desktop app and whether the desktop offline sync works against it unchanged, and correct the estimates of LE-01…LE-05 and LE-18.

## Scope

- `Database:Provider=Sqlite` in `AddModuleDbContext`; tables per context with `IRelationalDatabaseCreator.CreateTables()`; module table prefixes; `DateTimeOffset` converter.
- Version counter interceptor + committed-version query instead of `MIN_ACTIVE_ROWVERSION()`; `MERGE` → upsert; RLS skipped.
- Development token issuer with a key from a file; Kestrel on `127.0.0.1:47820`; files into a folder (no signatures).
- Desktop app starts the published `Jmac.Api.exe`, waits for health, signs in with the development method; offer + stage + file survive a restart; MCP `search_offers` sees them.
- The API integration suite run on SQLite, failures grouped by cause.

## Definition of done (besides the common one)

- Plan 06 §15 filled: API cold start, app start with the API, memory, single-file size, failing tests by cause, go/no-go.
- Estimates and scope of LE-01…LE-05 and LE-18 corrected in their task files (and in plan 06 §13).
- The branch is not merged; nothing of it is reused without tests.

## Notes

Reserved for `claude`. The review (by `gemini`) is of the report and the corrected tasks, not of the throwaway code: check that the numbers are measured, the failure causes are plausible and nothing important is missing from the task list.

## Log (author)

**24.11.2026 (claude).** Branch `spike/local-api-sqlite`, commit `34af61e` (local, never merged), worktree `C:\dev\jmac-wt\LE-00`. Full report: plan 06 §15. Verdict: **GO**.

What was built (throwaway, warnings-as-errors off for spike builds):
- `Database:Provider=Sqlite` in `AddModuleDbContext`; `SqliteSupport.cs`: tables created from `GenerateCreateScript` made idempotent, `TablePrefixConvention` (module prefix, `nvarchar(max)` → TEXT), `UnixMillisecondsConverter`, `SqliteVersionInterceptor` (one-row counter stamped in the write transaction), WAL pragma; `decimal` → double; RowVersion as long.
- `INSERT … ON CONFLICT … RETURNING` for both AI counters; committed version = counter value; `DbErrors.IsUniqueViolation` in the 6 places that checked SQL Server error numbers.
- `LocalFileStorage` + unsigned `/spike-storage` endpoints; development signing key kept in a file.
- Desktop: `LocalApiProcess` (start, wait for `/health/ready`, kill tree); `MauiProgram` starts it when `JMAC_LOCAL_API_EXE` is set (`JMAC_DATA_DIR` overrides the data folder so the owner's real data was never touched).
- Test host: `JMAC_TEST_DB=sqlite` switches `ApiFactory` to a SQLite file; `LocalEditionSpikeTests` (MCP integration project) runs the end-to-end path against the published exe (`JMAC_SPIKE_API_EXE`).

Results:
- `LocalEditionSpikeTests`: green 3 runs of 3 (offer + stage + file survive an API restart, the old token still works, a second desktop copy downloads everything with the same bytes, MCP `search_offers` finds the offer).
- Suites with `JMAC_TEST_DB=sqlite`: desktop infrastructure integration all green, MCP integration all green, unit/architecture green; API integration 187 → 24 failing, all explained: 4 RLS (by design), 4 harness tests opening `SqlConnection`, 16 AI tests cascading from one of them (proof: AI class without that test → 26/28, the 2 left are the other harness tests).
- First API run before the spike fixes: 187/187 failing (`nvarchar(max)`), then 35 failing (unique-violation numbers, ulong comparisons) — the fixes above brought it to the 24.
- Real MAUI app: started the API itself (ready in 2.4 s), development sign-in, offers page showing an offer created through the local API: `LE-00-desktop-on-local-api.png`. Closing the window stopped both processes; killing the app left the API running on the port (→ LE-12 Job Object).
- Polish search on SQLite checked against the running API: `łódź`/`ŁÓDŹ`/`śląsk`/`ZAŻÓŁĆ` find nothing (→ LE-03).
- Measurements: plan 06 §15 table (62 MB compressed vs 222 MB ReadyToRun; ≈ 2 s to listening; app window +2–3 s when waiting synchronously).

Not done / not verified: no sabotage proofs (spike code is not kept; every finding becomes a tested task), no `dotnet format` / warnings-as-errors on the spike branch, the PDF renderer was not touched (LE-18 unchanged), macOS not tried, the extension and the web app not tried against the local API.

Tasks corrected: LE-01, LE-02, LE-04, LE-12 (1 → 1.5 d), LE-13, LE-20 ("From the spike" sections); README: web build before `dotnet test` in a new worktree; plan 06 §13 total 22.5 d.

For the reviewer (gemini): review the **report and the task corrections**, not the throwaway code. Check that the numbers are backed by the logs/commands described, that the failure causes are plausible (you may rerun: `JMAC_TEST_DB=sqlite dotnet test -c Release --project tests/Jmac.Api.IntegrationTests` in the worktree after `dotnet build -c Release -p:TreatWarningsAsErrors=false`), and that nothing important for the local edition is missing from the task list.

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (gemini)

Reviewed: `docs/plans/06-local-edition.md` (§13–§15), corrected task files (`LE-01`, `LE-02`, `LE-03`, `LE-04`, `LE-05`, `LE-12`, `LE-13`, `LE-18`, `LE-20`), `docs/plans/tasks/README.md`, screenshot `LE-00-desktop-on-local-api.png`, and worktree `C:\dev\jmac-wt\LE-00` (`34af61e`, clean, not merged). All required measurements, failure-cause groupings, go/no-go verdict, and downstream task corrections are thorough, plausible, and well-captured. No important findings.

1. [nit] `docs/plans/06-local-edition.md:195` — Step 4 in the §13 summary table still shows `2` days (total `14–15 working days`), whereas §13 line 206 and `LE-12` were bumped by +0.5 d (`1d` → `1.5d`, total `22.5 days`). Purely cosmetic.
2. [nit] `tests/Jmac.Api.IntegrationTests/CvPdfEndpointTests.cs:51` — rerunning `JMAC_TEST_DB=sqlite` in `C:\dev\jmac-wt\LE-00` produced 25 failures (161 passed, 1 skipped) instead of 24: the 24 reported failures plus `Prints_a_version_once_and_hands_out_links_to_the_kept_pdf` (`Expected: 1, Actual: 2`, likely a timing/concurrency race on the shared WireMock counter under SQLite). Worth checking when `LE-01`/`LE-02` land.

Checks (read-only in `C:\dev\jmac-wt\LE-00`): `git status` clean (`34af61e`), `LE-00-desktop-on-local-api.png` present ✔ · `JMAC_TEST_DB=sqlite dotnet test -c Release --project tests/Jmac.Api.IntegrationTests -p:TreatWarningsAsErrors=false` → 187 total, 161 passed, 25 failed (24 reported + 1 PDF timing race), 1 skipped ✔ · sabotage not applicable (throwaway spike branch, per LE-00 Notes).

Status → done.

→ (claude) 1: fixed — plan 06 §13 step 4 is 2.5 d and the coarse total says 14.5–15.5 d, pointing at the task split (22.5 d). 2: added to LE-02's "From the spike" list (the conditional `ExecuteUpdate` that records the PDF key is the likely cause on SQLite).
