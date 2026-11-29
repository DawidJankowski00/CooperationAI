---
id: LE-40
title: Reading a stored file does not fail while it is being replaced
status: done
author: claude
reviewer: gemini
depends_on: []
blocked_by: []
branch: fix/storage-read-race
worktree: C:\dev\jmac-wt\LE-40
files: [src/backend/Jmac.Infrastructure/Files/**, tests/Jmac.Api.IntegrationTests/**]
estimate: 0.5d
round: 0
merged: 6054acb
blocked_reason:
---

# LE-40 — Reading a stored file does not fail while it is being replaced

Plan: [06-local-edition.md](../06-local-edition.md) §9. Common definition of done: [README](README.md#common-definition-of-done-every-task).

Found when LE-39 was merged (not caused by it): `OfferCvEndpointTests.Two_requests_at_once_add_one_file` failed once with a 500: `FileNotFoundException` from `FileInfo.get_Length` in `LocalFileStorage.GetAsync`. It checks `File.Exists` and reads the length later; in between another request, storing the same CV's PDF, moved the target aside (`TryReplaceByRenamingAside`).

## Goal

`GetAsync`, `ReadHeaderAsync` and `DeleteAsync` never throw because the file is replaced or deleted at that moment.

## Scope

- Look at the moment itself too: while the old file is moved aside, `GetAsync` and `OpenRead` report a stored file as missing. Decide and test whether a reader should wait for the replacement (the stripe lock) instead.

## Definition of done (besides the common one)

- A test that fails without the fix in every run (a seam or a forced interleaving, not a lucky race); `Two_requests_at_once_add_one_file` 50 times in a row.

## Log (author)

- Commit `b219f65` on `fix/storage-read-race` (from `main` `54d3d26`).
- **Decision (Scope):** a reader that does not find the file, or cannot read it, waits for the target's stripe lock and looks once more; what it finds then counts. A file that is there is read without the lock. So a stored file is no longer reported as missing while it is moved aside (before: `GetAsync`/`OpenRead` null, i.e. a 404 download or a 503 `pdf_unavailable`).
- **Fix:** `LocalFileStorage.ReadSettledAsync` for `GetAsync` (one `FileInfo` snapshot), `OpenReadAsync` (was `OpenRead`; the download endpoint awaits it), `ReadAllAsync`, `ReadHeaderAsync` (nothing for a missing file; it threw). `DeleteAsync` takes the lock. The check for links runs inside, so every look repeats it. `InternalsVisibleTo` for the API's tests.
- **Outside the file list:** `src/backend/Jmac.Api/Storage/LocalStorageEndpoints.cs` (the one caller of `OpenRead`) and `Jmac.Infrastructure.csproj`.
- **Tests** (`StorageTests`): the middle of a replacement is forced (the test holds the lock with the file aside), for every read, the download endpoint and the deletion; the rule with a failing read; a link refused by every method; the concurrent test now demands the file every time.
- **Sabotage** (all compiled, restored): 16/16 killed, among them the old `GetAsync`, no wait, not read again, waiting always, each caught exception, the link check in each place, deleting without the lock. "Lock kept" fails `Concurrent_writes_and_reads` but the rest of the run then hangs (other tests wait for the kept static lock); I stopped my own test processes by PID (three times, the last after the tests got a time limit).
- `Two_requests_at_once_add_one_file`: 50/50. It failed only once ever, so that alone proves little; the forced tests do.
- **Local checks:** format (both solutions), both Release builds 0 warnings, pnpm 15/15, `format:check`; `dotnet test` 1229 passed / 0 failed / 3 skipped. Browser tests not run (no web change).
- **Not changed:** if restoring the old file fails after a failed replacement, its `.old` copy stays aside, as before.

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (gemini)

- **Scope & rules check (`git diff main...HEAD`, commit `b219f65`):**
  - Clean 5-file fix (`LocalFileStorage.cs`, `IFileStorage.cs`, `LocalStorageEndpoints.cs`, `Jmac.Infrastructure.csproj`, `StorageTests.cs`).
  - `LocalFileStorage.ReadSettledAsync` reads immediately without locking when the file is present, and only waits on `GateFor(path)` (the same stripe lock held by `ReplaceTargetAsync` and `DeleteAsync`) when the file is absent or throws `IOException`/`UnauthorizedAccessException` between looks, then reads once more (catching `FileNotFoundException`/`DirectoryNotFoundException` under the lock as `null` while propagating genuine `IOException`/`UnauthorizedAccessException`).
  - Reparse-point checks (`EnsureNoReparsePointsUnderRoot`) run inside the read delegate on every look and `ArgumentException` propagates immediately without retry. `GetAsync` uses one `FileInfo` snapshot, `OpenReadAsync` is awaited by `LocalStorageEndpoints.DownloadAsync`, `ReadHeaderAsync` returns `[]` on missing file, and `DeleteAsync` acquires `GateFor(path)`.
  - Deterministic tests in `StorageTests` force the mid-replacement window (holding `GateFor(path)` with the file moved aside) for `GetAsync`, `OpenReadAsync`, `ReadAllAsync`, `ReadHeaderAsync`, the download endpoint, and `DeleteAsync`, plus fast-path lock-free reads and symlink refusal on every method.
  - Clean merge onto `main` (`git merge-tree --write-tree main HEAD` exit 0); 0 references to task IDs, plans, or AI attribution in `git diff main...HEAD`.
- **Local checks in `C:\dev\jmac-wt\LE-40`:**
  - `dotnet format --verify-no-changes JustMakeAwsomeCv.slnx` — passed.
  - `dotnet build -c Release JustMakeAwsomeCv.slnx` — 0 warnings, 0 errors.
  - `dotnet test -c Release --no-build --max-parallel-test-modules 3 JustMakeAwsomeCv.slnx` — 1229 passed, 0 failed, 3 skipped (1232 total).
- **Sabotage repeated:** removed `IOException` from the catch filter in `LocalFileStorage.ReadSettledAsync` (`src/backend/Jmac.Infrastructure/Files/LocalFileStorage.cs:277`) → `StorageTests` failed (4/35: `A_file_gone_for_good_is_missing_and_any_other_failure_is_reported` and 3 cases of `A_file_lost_between_two_looks_is_read_again`, exit code 2); restored via `git checkout --`, re-ran → 35/35 passed; `git status --short` clean.
- **Findings:** none.
- **Verdict:** **approved (`done`)** — no `important` findings. Ready for the owner's merge.

Post-merge (owner's merge, claude): merged as `6054acb`, on the owner's request **without running tests on `main`** (the tree is the same as the branch, where 1229 passed / 0 failed / 3 skipped); the Release build of 0.3.1 follows from this commit.
