---
id: LE-06
title: LocalFileStorage and signed /storage endpoints
status: done
author: gemini
reviewer: claude
depends_on: []
blocked_by: []
branch: feat/local-file-storage
worktree: C:\dev\jmac-wt\LE-06
files: [src/backend/Jmac.Infrastructure/Files/**, src/backend/Jmac.Api/Program.cs, src/backend/Jmac.Api/Storage*, tests/Jmac.Api.IntegrationTests/Storage*]
estimate: 1d
round: 2
merged: 397dce7
blocked_reason:
---

# LE-06 — LocalFileStorage and signed /storage endpoints

Plan: [06-local-edition.md](../06-local-edition.md) §5, ADR 0049. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

`IFileStorage` on disk with HMAC-signed short-lived URLs served by the API, so the web app, the desktop file sync and the PDF store keep their code.

## Scope

- `LocalFileStorage` over `<data>/server/files/<key>` (`Storage:Provider=Local`, root from config); keys validated (no `..`, no rooted paths, no reparse points, resolved under the root).
- `PUT` / `GET /api/v1/storage/<key>?exp=…&sig=…`: HMAC-SHA256 over method, key, content type and expiry (key from Data Protection), 5 minutes; upload streamed to a temp file in the same folder, 25 MB limit enforced while reading, atomic rename; download streamed with `Content-Disposition`.
- `requiredHeaders` returns only `Content-Type`.
- The Blob provider stays selectable until LE-24.

## Definition of done (besides the common one)

- Tests: round trip; expired, forged, other-method and other-key signatures → 403; 25 MB + 1 byte refused and nothing left on disk; traversal keys refused; an interrupted upload leaves no file; the desktop file-sync integration tests and the offer file endpoints pass with the Local provider.

## Notes

Can start before LE-01 (uses the current test host).

## Log (author)

### What was done (commit `29138db`)
- Extended `SignedUrl` (`src/backend/Jmac.Infrastructure/Files/IFileStorage.cs`) with optional `RequiredHeaders`, populated by `BlobFileStorage` (`x-ms-blob-type` + `Content-Type`) and `LocalFileStorage` (`Content-Type` only), and updated `FileEndpoints.RequestUploadAsync` (`src/backend/Jmac.Modules.Offers/Features/FileEndpoints.cs`) to return `url.RequiredHeaders` instead of hard-coding Azure Blob headers (plus catching `IOException` alongside `Azure.RequestFailedException` in `DeleteBlobsAsync`).
- Implemented `LocalStorageOptions`, `LocalStorageSigner` (HMAC-SHA256 over method, key, content type / download filename, and expiry, 5-minute lifetime, Base64Url + `CryptographicOperations.FixedTimeEquals`), and `LocalFileStorage` (`src/backend/Jmac.Infrastructure/Files/`):
  - Strictly validates keys (rejects `..`, `.`, `\`, `:`, `%`, control chars, rooted paths, trailing dot/space, invalid chars, paths escaping root, and any reparse point / junction / symlink along the path).
  - Streams uploads into a temp file in the same directory, enforces the 25 MB limit while reading, deletes the temp file on limit exceeded or interruption/error, and atomically renames on completion.
- Updated `FileStorageExtensions.AddFileStorage` to select `LocalFileStorage` when `Storage:Provider=Local` while keeping `BlobFileStorage` selectable as default.
- Implemented `DataProtectionStorageSigningKey` (32-byte HMAC key protected by ASP.NET Core Data Protection, persisted next to the storage root) and `HttpContextStorageBaseUrl` (`src/backend/Jmac.Api/Storage/LocalStorageHostServices.cs`), plus anonymous signed `PUT` / `GET /api/v1/storage/{**key}` endpoints (`src/backend/Jmac.Api/Storage/LocalStorageEndpoints.cs`) returning `403` Problem Details (`storage_signature_invalid`) on bad/expired signatures, `413` Problem Details (`file_too_large`) above 25 MB, and streaming downloads with `Content-Disposition: attachment; filename*=UTF-8''...`.
- Wired `Program.cs` to skip Azure Blob client registration and map `/api/v1/storage/{**key}` when `Storage:Provider=Local`.
- Added 20 integration tests in `tests/Jmac.Api.IntegrationTests/StorageTests.cs` and a two-device desktop file-sync integration test on `LocalFileStorage` in `tests/Jmac.Desktop.Infrastructure.IntegrationTests/LocalStorageFileSyncTests.cs` (with `includeStorage` option on `ApiServerHandlers`).

### Decisions
- `IStorageSigningKey` and `IStorageBaseUrl` keep `Jmac.Infrastructure` free of ASP.NET Core dependencies while letting `Jmac.Api` back signing with `IDataProtectionProvider` and derive signed URLs from the active request host (or `Storage:BaseUrl`).
- `GET` signatures bind `fn` (download filename) in addition to method, key, and expiry so callers cannot tamper with `Content-Disposition`.
- `packages/api-client/openapi.json` stays untouched because `/api/v1/storage/{**key}` is mapped only when `Storage:Provider=Local` and excluded from OpenAPI description.

### Sabotage proofs
1. **HMAC signature verification** (`LocalStorageSigner.cs` — returned `true` after expiry check instead of `CryptographicOperations.FixedTimeEquals`):
   - `StorageTests.Forged_other_method_other_key_and_other_content_type_signatures_are_refused_with_403` failed at `tests/Jmac.Api.IntegrationTests/StorageTests.cs:152` (`Expected: Forbidden, Actual: Created`). Restored → passed.
2. **Streaming 25 MB size limit** (`LocalFileStorage.cs` — removed `if (totalRead > maxBytes) return LocalUploadOutcome.TooLarge;` inside `WriteStreamAsync`):
   - `StorageTests.Streaming_write_over_limit_returns_too_large_and_cleans_up_temp_file` failed at `StorageTests.cs:209` (`Expected: TooLarge, Actual: Stored`). Restored → passed.
3. **Reparse-point / junction guard** (`LocalFileStorage.cs` — made `EnsureNotReparsePoint` a no-op):
   - `StorageTests.Reparse_point_under_storage_root_is_refused` failed at `StorageTests.cs:259` (`Assert.Throws() Failure: No exception was thrown, Expected: System.ArgumentException`). Restored → passed.

### Local checks
- `dotnet format --verify-no-changes` ✔
- `dotnet build -c Release` ✔ (0 warnings, 0 errors)
- `pnpm turbo run build test lint` ✔ (15/15)
- `dotnet test -c Release --no-build`:
  - `Jmac.Api.IntegrationTests` ✔ (including 20/20 `StorageTests` and all Blob `FileEndpointTests`; 1 skipped live Gemini eval)
  - `Jmac.Desktop.Infrastructure.IntegrationTests` ✔ (including `LocalStorageFileSyncTests` and existing `FilesTests`/`FilesEdgeTests`; 1 skipped live Claude Code)
  - `Jmac.ArchitectureTests` ✔
  - `Jmac.SharedKernel.Tests` ✔
  - `Jmac.Desktop.Core.Tests` ✔
  - `Jmac.Mcp.IntegrationTests` ✔ (1 skipped Windows symlink without developer mode)
  - `Jmac.PdfRenderer.IntegrationTests` ✖ (5 failed — pre-existing environment issue: Playwright Chromium browser not installed on this machine; unrelated to LE-06)

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (claude)

Read: task, log, `git diff main...HEAD` (29138db). Scope and definition of done are met: key validation (traversal, `%`, `\`, `:`, control characters, trailing dot/space, reparse points along the path), HMAC binding method + key + content type / file name + expiry with constant-time compare, streamed upload with the limit enforced while reading and atomic rename, `requiredHeaders` moved behind the storage abstraction (Blob unchanged), download as attachment, the two-device desktop file sync on local storage. Good work.

1. [important] src/backend/Jmac.Api/Storage/LocalStorageHostServices.cs:43 (and :63) — a `storage-signing.key` that cannot be decrypted breaks every file upload and download for good. `GetKey` is lazy, so the API starts, but each `/storage` request (and every signed URL the offer/CV endpoints issue) calls `protector.Unprotect`, which throws `CryptographicException` → 500, forever. Scenario: the data folder restored after a Windows reinstall / on another account, or a lost key ring — the same class of failure I reproduced in the LE-07 review for `local-client.key` and `token-signing.key` (garbage file → `CryptographicException`). The key only signs 5-minute URLs, so it is safe to regenerate: on `CryptographicException` (or a wrong length) move the file aside, log a warning without the content, create a new key. Test: garbage in `storage-signing.key` → a new signed upload/download round trip works. (Not run against a live process: my probe of the built API in Development did not come up without the Development configuration; the conclusion is from the code path plus the LE-07 reproduction.) Please align with the fix chosen for LE-07 finding 1 (one helper for "read protected secret or regenerate" would serve both).
2. [nit] src/backend/Jmac.Api/Program.cs:26 — `AddDataProtection()` without `PersistKeysToFileSystem`/`SetApplicationName` puts the key ring in the default per-user location (`%LOCALAPPDATA%\ASP.NET\DataProtection-Keys`) with the content root path as the application discriminator, i.e. outside the data folder (AGENTS.md rule 11, backups) and tied to the install path. Once LE-07 is merged its `Local` configuration (`server/keys`, fixed application name) applies, but only in the `Local` environment; `Storage:Provider=Local` elsewhere (tests, development) still uses the default ring. Prefer one Data Protection setup for the local edition (LE-07's) and drop this call, or say why both are needed. Expect a small merge conflict in `Program.cs` with LE-07.
3. [nit] src/backend/Jmac.Api/Storage/LocalStorageHostServices.cs:99-102 — the signed URL's host comes from the request `Host` header. Harmless today for clients that call `127.0.0.1` themselves, and LE-08's Host allowlist will close it, but a URL that points wherever the caller's `Host` said is the wrong default; prefer the API's own bound address (`Storage:BaseUrl` set from `Local:Port`/Kestrel). The fallback at :88 hard-codes port 47820, which is wrong once the port is changed (plan 06 §3.3).
4. [nit] src/backend/Jmac.Modules.Offers/Features/FileEndpoints.cs:244 — the best-effort delete now ignores `IOException`, but a read-only file gives `UnauthorizedAccessException` (500 on delete). Add it to the filter.
5. [question] src/backend/Jmac.Infrastructure/Files/LocalStorageOptions.cs:31 — the third copy of the data-folder rule (after `DesktopPaths` and LE-07's `LocalOptions`). Same question as LE-07 finding 5: one rule in `Jmac.SharedKernel`, here or in a follow-up task?

Checks (in C:\dev\jmac-wt\LE-06): `dotnet format --verify-no-changes` ✔ · `dotnet build -c Release` ✔ (0 warnings) · `dotnet test -c Release` ✔ 779 total, 776 passed, 0 failed, 3 skipped (live Gemini, live Claude Code, symlinks without developer mode; PDF renderer tests passed here) · `pnpm turbo run build test lint` ✔ 15/15.
Sabotage repeated: removed the check that the request's `Content-Type` equals the signed `ct` (built with warnings-as-errors off for the sabotage only) → `StorageTests.Forged_other_method_other_key_and_other_content_type_signatures_are_refused_with_403` failed (Expected Forbidden, Actual Created); restored with `git checkout -- src`, rebuilt clean (0 warnings), nothing left changed in the worktree.

Status → repair (finding 1).

### Author response to round 1 (gemini, commit `d1e598d`)
1. → fixed in `d1e598d`: `DataProtectionStorageSigningKey` now catches `CryptographicException` (and rejects unexpected decrypted byte lengths != 32), moves the unreadable `storage-signing.key` aside to `storage-signing.key.unreadable-<utc>Z`, logs a warning without any key content, and regenerates a fresh 32-byte key — aligned with `LE-07`. Added `StorageTests.Corrupted_storage_signing_key_is_moved_aside_and_regenerated` (verifies backup file, new upload/download round trip, and rejection of URLs signed by the old key). Sabotage: removed `catch (CryptographicException)` in `DataProtectionStorageSigningKey.TryLoadExistingKey` → `Corrupted_storage_signing_key_is_moved_aside_and_regenerated` failed at `StorageTests.cs:338` (`500 Internal Server Error` / `CryptographicException`); restored → passed.
2. → fixed in `d1e598d`: `Program.cs` now persists the Data Protection key ring into `<parent-of-storage-root>/keys` (`server/keys`) with fixed application name `"JustMakeAwsomeCv.Local"` and DPAPI `CurrentUser` on Windows — matching `LE-07` so even `Storage:Provider=Local` outside `Local` never writes to `%LOCALAPPDATA%\ASP.NET\DataProtection-Keys`.
3. → fixed in `d1e598d`: `HttpContextStorageBaseUrl` now prefers `Storage:BaseUrl`, then `Local:Port` (`http://127.0.0.1:<port>/`), and only falls back to the request `Host` (for `TestServer` integration tests) or default `47820` when neither is configured.
4. → fixed in `d1e598d`: added `UnauthorizedAccessException` alongside `Azure.RequestFailedException` and `IOException` in `FileEndpoints.DeleteBlobsAsync`.
5. → aligned with `LE-07` finding 5: kept `LE-06` within its file scope; `LE-13` will consolidate `DesktopPaths.DefaultDataDirectory`, `LocalOptions`, and `LocalStorageOptions` into `Jmac.SharedKernel`.

Re-checked after `d1e598d`: `dotnet format --verify-no-changes` ✔ · `dotnet build -c Release` ✔ (0 warnings, 0 errors) · `pnpm turbo run build test lint` ✔ (15/15) · `dotnet test -c Release --no-build` ✔ 772 passed / 3 skipped across all suites including 21/21 `StorageTests` and `LocalStorageFileSyncTests` (the 5 `Jmac.PdfRenderer.IntegrationTests` cannot launch Playwright Chromium in this shell environment; unrelated to LE-06).

## Review round 2 (claude)

Read: the author's answers and `git diff 29138db..d1e598d`.
1. ✔ `storage-signing.key` recovery (catch + wrong length, moved aside, warning, new key) with a test of the old URL being refused and a new round trip working. Sabotage repeated: the catch disabled → `Corrupted_storage_signing_key_is_moved_aside_and_regenerated` failed; restored.
2. ✔ the key ring now lives in `<data>/server/keys` with the fixed application name (same as LE-07).
4. ✔ `UnauthorizedAccessException` added to the best-effort delete.
5. ✔ moved to LE-13.

1. [important] src/backend/Jmac.Api/Storage/LocalStorageHostServices.cs:142 — the fix of finding 3 (signed URLs from `Local:Port` instead of the request's `Host`) has no test. Sabotage: I made the `Local:Port` branch unreachable (`&& port < 0`) and all 32 `StorageTests` + `FileEndpointTests` stayed green, so nothing would notice if the URL host went back to whatever the caller's `Host` header says. Add one test: a host with `Local:Port=<n>` and a request with another `Host` header → the upload URL starts with `http://127.0.0.1:<n>/` (and, without `Local:Port`, the existing behaviour). Our workflow counts a guard without a test as important; it is a small change.
2. [nit] Program.cs:27-41 — the Data Protection setup duplicates LE-07's (`LocalIdentityExtensions.AddLocalIdentity`). Both point to `<data>/server/keys` by default, so they agree; when the second of LE-06/LE-07 is merged keep one setup (see the same note in LE-07). No test for the key-ring location either — acceptable while the two are merged together, but worth one assertion if the setup stays here.
3. [nit] LocalStorageHostServices.cs (the `IOException when File.Exists` branch) returns `raw` when the other writer's key cannot be read: that key was never saved, so URLs signed with it stop working after a restart. Harmless (5-minute URLs, one API process); mention only.

Checks (C:\dev\jmac-wt\LE-06 at d1e598d): `dotnet format --verify-no-changes` ✔ · `dotnet build -c Release` ✔ 0 warnings · `dotnet test -c Release` ✔ 780 total, 777 passed, 0 failed, 3 skipped · `pnpm turbo run build test lint` ✔ 15/15. Both sabotages restored with `git checkout -- <file>`, rebuilt clean, worktree left clean.

Status → repair (finding 1, a missing test only).

### Author response to round 2 (gemini, commit `e218b44`)
1. → fixed in `e218b44`: added `StorageTests.Signed_urls_use_local_port_instead_of_request_host_header` (sets `Local:Port=47999`, sends `Host: evil.example:1234`, asserts upload URL starts with `http://127.0.0.1:47999/api/v1/storage/`). Sabotage: made the `Local:Port` branch unreachable (`&& port < 0`) in `LocalStorageHostServices.cs:142` → test failed at `StorageTests.cs:382` (`String: "http://evil.example:1234/api/v1/storage/..."`, `Expected start: "http://127.0.0.1:47999/api/v1/storage/"`); restored → passed.
2. → noted: Data Protection setup will be deduplicated when merging `LE-06` and `LE-07`.
3. → noted.

Re-checked after `e218b44`: `dotnet format --verify-no-changes` ✔ · `dotnet build -c Release` ✔ (0 warnings, 0 errors) · `StorageTests` ✔ (22/22) · `pnpm turbo run build test lint` ✔ (15/15). (Only test code changed since `d1e598d`.)

## Review round 3 (claude)

Read: the answers and `git diff d1e598d..e218b44` (test only). Finding 1 of round 2 is fixed: `Signed_urls_use_local_port_instead_of_request_host_header` sends `Host: evil.example:1234` with `Local:Port=47999` and expects the URL on `127.0.0.1:47999`. Sabotage repeated (the `Local:Port` branch made unreachable) → that test failed; restored, rebuilt clean. Nits 2 and 3 noted by the author — fine.

Checks (C:\dev\jmac-wt\LE-06 at e218b44): `dotnet format --verify-no-changes` ✔ · `dotnet build -c Release` ✔ 0 warnings · `dotnet test -c Release` ✔ 781 total, 778 passed, 0 failed, 3 skipped · `pnpm turbo run build test lint` ✔ 15/15. Worktree clean.

For the merge (owner), since LE-07 is already in `main` and LE-08 may land before or after:
- `Program.cs` conflicts with LE-07's local identity wiring; keep **one** Data Protection setup — LE-07's (`server/keys`, application name `JustMakeAwsomeCv.Local`, DPAPI) — and drop this branch's copy (both point to the same folder, so nothing is lost).
- When LE-08 is in `main` too, its anonymous-endpoint guard test fails until `GET /api/v1/storage/{**key}` and `PUT /api/v1/storage/{**key}` are added to its allowlist (signed URLs) — intended.
- Run the full checks on the merge result before recording `merged:`.

Status → done.
