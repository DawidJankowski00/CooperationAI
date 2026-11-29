---
id: LE-26
title: LocalFileStorage: replacing a file that is being read fails on Windows
status: done
author: gemini
reviewer: claude
depends_on: [LE-24]
blocked_by: []
branch: fix/local-storage-concurrent-write
worktree: C:\dev\jmac-wt\LE-26
files: [src/backend/Jmac.Infrastructure/Files/LocalFileStorage.cs, tests/Jmac.Api.IntegrationTests/**]
estimate: 0.25d
round: 1
merged: e1a6e44
blocked_reason: 
---

# LE-26 — LocalFileStorage: replacing a file that is being read fails on Windows

Plan: [06-local-edition.md](../06-local-edition.md) §5. Common definition of done: [README](README.md#common-definition-of-done-every-task).

Found in the LE-24 review (round 2): `CvPdfEndpointTests.Two_requests_at_the_same_time_both_get_the_pdf` failed once in a full run of `Jmac.Api.IntegrationTests` (passed in 2 more full runs and 5 isolated runs). LE-24 switched the test host from Azure Blob to `LocalFileStorage`, which exposed it.

## Goal

Two requests that write the same key at the same time (two clicks on "PDF", two devices) both succeed, also while a third request reads that key.

## Scope

- Likely cause: `LocalFileStorage` writes into a temp file and replaces the target with `File.Move(temp, target, overwrite: true)`, while reads open the target with `FileShare.Read` only. On Windows, replacing a file that another handle has open without `FileShare.Delete` fails with a sharing violation (`IOException`) → 500. `CvEndpoints.PdfAsync` reads the existing key (`storage.GetAsync`) and then writes it, so two parallel requests can hit that window.
- Fix: open reads with `FileShare.Read | FileShare.Delete`, and/or retry the replace briefly on a sharing violation (the content for a key is the same, so the second writer may also keep the first file).
- Confirm the cause first (reproduce with a test that holds a read stream open while `PutAsync` replaces the key).

## Definition of done (besides the common one)

- A deterministic integration test: a reader holds the file open while the same key is written → the write succeeds and a later read returns the new bytes; sabotage (revert the fix) makes it fail on Windows.
- `CvPdfEndpointTests` passes in 10 consecutive full runs of the API test project.

## Log (author)

- Commit `d518126` on `fix/local-storage-concurrent-write` (based on `main` `b264b86` with LE-24 merged):
  - **Root cause confirmed**: wrote deterministic reproduction tests in `tests/Jmac.Api.IntegrationTests/StorageTests.cs` (`Replacing_a_key_while_a_reader_holds_it_open_succeeds_and_later_reads_see_new_bytes` and `Concurrent_writes_and_reads_on_the_same_key_all_succeed`) before changing production code; both failed deterministically on Windows with `System.UnauthorizedAccessException: Access to the path is denied.` at `File.Move(tempPath, targetPath, overwrite: true)` (`LocalFileStorage.cs:189`).
  - **Fix (`src/backend/Jmac.Infrastructure/Files/LocalFileStorage.cs`)**:
    - Opened read handles (`ReadHeaderAsync` and `OpenRead`) with `FileShare.Read | FileShare.Delete` (and handled concurrent `FileNotFoundException` in `OpenRead` by returning `null`).
    - Replaced direct `File.Move(tempPath, targetPath, overwrite: true)` with `ReplaceTargetAsync`: attempts direct atomic `File.Move` first; on `IOException` or `UnauthorizedAccessException`, renames the open existing target aside (`TryReplaceByRenamingAside` to a unique `.old` sibling, which succeeds on Windows when readers hold `FileShare.Delete`), moves `tempPath` into `targetPath`, and unlinks the retired file (restoring it if the second move fails), with up to 5 short retries for simultaneous writers racing on the same key.
- **Sabotage proof**: running both new `StorageTests` against the unfixed `LocalFileStorage` failed 2/2 with `System.UnauthorizedAccessException: Access to the path is denied` at `LocalFileStorage.WriteStreamAsync`; with the fix applied both pass deterministically.
- **Local checks**:
  - `dotnet format --verify-no-changes JustMakeAwsomeCv.slnx`: pass
  - `dotnet build -c Release JustMakeAwsomeCv.slnx`: 0 warnings, 0 errors
  - `StorageTests | CvPdfEndpointTests`: 30/30 passed
  - **10 consecutive full runs** of `dotnet test tests/Jmac.Api.IntegrationTests -c Release --no-build`: **10/10 passed** (0 failures)
  - `Jmac.ArchitectureTests` (14/14), `Jmac.SharedKernel.Tests` (72/72), `Jmac.Desktop.Core.Tests` (263/263): all passed
  - `pnpm turbo run build test lint`: 15/15 passed
- **Repair round 1** (commit `052d9b7` on `fix/local-storage-concurrent-write`):
  - Finding 1 (`important` — contention / flakiness under 16 concurrent writers): fixed in `052d9b7` — added a 64-stripe `SemaphoreSlim` (`WriteLocks`, keyed by target path) around `ReplaceTargetAsync` so concurrent writers to the same key serialize only the final rename/replace step, switched the retry loop from a fixed 5 attempts to a 2-second deadline (`ReplaceDeadline`) with exponential backoff (10 ms → 100 ms), and fixed a TOCTOU `FileNotFoundException` in `EnsureNotReparsePoint` (caught during the 20× stress run when `File.GetAttributes` raced with a concurrent rename-aside).
  - Finding 2 (`nit` — brief rename-aside window): fixed in `052d9b7` — documented the window in a comment on `TryReplaceByRenamingAside`.
  - Finding 3 (`nit` — stray `.old` files): declined for this repair — `.old` files are unlinked immediately on Windows once the reader closes its `FileShare.Delete` handle; a startup sweep can be tracked separately if ever needed.
  - **Verification**: `dotnet format --verify-no-changes` pass, `dotnet build -c Release` 0 warnings/0 errors, **`StorageTests` passed 20/20 consecutive runs** (23 tests × 20 = 460/460 passed, 0 failures).

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (claude)

Reviewed `d518126` (`git diff main...HEAD`, base `b264b86`). `dotnet format --verify-no-changes` OK, `dotnet build -c Release` OK; `Jmac.Api.IntegrationTests` in full: 318/318. Reads opening with `FileShare.Read | FileShare.Delete` plus "rename the open target aside, then move" is the right approach on Windows. The owner limited test runs, so the investigation below is from one observation and the code.

**1. important — under contention the write still gives up, and the new test is flaky.** `ReplaceTargetAsync` (`LocalFileStorage.cs:237`) tries at most 5 times (15–60 ms apart) and then rethrows. `Concurrent_writes_and_reads_on_the_same_key_all_succeed` runs 16 writers and 16 readers on one key; in one of my two runs of `StorageTests` **with the fix in place** it failed (a sabotage attempt did not compile, so the binary was the fixed one; the message was not captured). With 16 writers renaming the same target aside, a writer can lose all 5 rounds → `IOException`/`UnauthorizedAccessException` → in production a 500. Two PDF clicks rarely hit this, but a flaky test in the suite will keep failing full runs (as the PDF test did). Fix: retry until a deadline (e.g. 2 s with growing delay) instead of a fixed 5 attempts; or, since a key's content is written by one logical operation, treat "another writer already replaced the target during my attempts" as success. Then run `StorageTests` 20 times in a row and put the count in the Log.

**2. nit — a short window with no file.** In `TryReplaceByRenamingAside` the target is moved aside before the new file is moved in; a reader in between gets "not found" (`OpenRead` → null, `GetAsync` → null → the PDF endpoint renders again, a download link 404s). Acceptable for this use; worth a comment.

**3. nit — `.old` files can stay.** If deleting the retired file fails (or the restore path loses the race), `.…​.old` files remain in the storage folder; a start-up sweep of `*.old`/`*.tmp` older than a day would keep the folder clean.

Verdict: **repair** (finding 1). The owner decided to open the PR without this task; it follows later.

## Review round 2 (claude)

Checked the answers to round 1 in `052d9b7` (`git diff d518126 052d9b7`), on a temporary merge of `main` (`61be625`) with the branch — the branch itself predates the fix that keeps builds out of the default data folder. The merge is clean; `dotnet build -c Release tests/Jmac.Api.IntegrationTests` 0 warnings/0 errors; format of the two changed files OK.

- **Finding 1 — fixed.** The replace step is serialized per target path (64 stripes) and retried until a 2 s deadline. `StorageTests` + `CvPdfEndpointTests`: 33/33; `Concurrent_writes_and_reads_on_the_same_key_all_succeed` 5/5 more runs (the author's 20/20 for `StorageTests` not repeated). **Sabotage** (`SemaphoreSlim(64, 64)` and a 1-tick deadline, compiled): the test fails 5/5; restored.
- **Finding 2 (nit) — fixed** (comment on `TryReplaceByRenamingAside`).
- **Finding 3 (nit) — declined**, accepted: a file deleted while a reader holds it goes away with the last handle.

**Remaining nits (not blocking):** `GetAsync` can still throw `FileNotFoundException` from `info.Length` if the file is moved aside between `File.Exists` and the size read (and `ReadHeaderAsync` on open) — the same window existed before the repair; `OpenRead` already maps it to `null`.

Verdict: **done**.

Post-merge (owner's merge, claude): one full check on `main` after `e1a6e44` — format, both Release builds, pnpm 15/15 (cached), 922 passed / 0 failed / 3 skipped, data folder unchanged.
