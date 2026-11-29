---
id: LE-07
title: Local identity: owner, persistent signing key, token exchange
status: done
author: gemini
reviewer: claude
depends_on: []
blocked_by: []
branch: feat/local-identity
worktree: C:\dev\jmac-wt\LE-07
files: [src/backend/Jmac.Api/Auth/**, src/backend/Jmac.Api/Local/**, src/backend/Jmac.Modules.Identity/**, src/backend/Jmac.Api/appsettings.Local.json]
estimate: 1d
round: 1
merged: 03ece10
blocked_reason:
---

# LE-07 — Local identity: owner, persistent signing key, token exchange

Plan: [06-local-edition.md](../06-local-edition.md) §6, ADR 0047. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

In the `Local` environment the API needs no identity provider: it signs its own tokens with a persistent key and issues them to holders of the local client secret.

## Scope

- `Local` environment and `appsettings.Local.json`; Entra configuration not required there; the development endpoint stays Development-only.
- Data Protection key ring in `<data>/server/keys` (DPAPI on Windows); `LocalTokenIssuer` (from `DevelopmentTokenIssuer`) signs with a persistent key, issuer `http://127.0.0.1/local`.
- First start: create the local owner (subject `local|owner`, OS user name as the default name) and `server/local-client.key` (random 32 bytes, DPAPI CurrentUser).
- `POST /api/v1/local/token` exchanges the secret (constant-time compare) for a 12 h token.

## Definition of done (besides the common one)

- Tests: a token still works after an API restart; a wrong secret → 401; the owner is created once (two parallel first starts); the development endpoint is absent in `Local`; a token signed by another key is refused.

## Notes

Can start before LE-01. Rate limiting and the Host/Origin rules are LE-08.

## Log (author)

### What was done (commit `c9e2431`)
- Added the `Local` environment helper (`src/backend/Jmac.Api/Local/LocalEnvironment.cs`), `LocalOptions` (`src/backend/Jmac.Api/Local/LocalOptions.cs`, resolving `<data>/server/{keys,local-client.key,token-signing.key}` with the same default data directory rule as `DesktopPaths`), and `src/backend/Jmac.Api/appsettings.Local.json`.
- Wired `Program.cs` so `Local` skips Entra `AuthOptions` startup validation, skips HSTS, keeps `/api/v1/dev/token` Development-only, registers Data Protection key ring in `<data>/server/keys` (`ProtectKeysWithDpapi(protectToLocalMachine: false)` on Windows), runs `LocalIdentityInitializer` on startup, and maps `POST /api/v1/local/token`.
- Implemented `LocalClientSecretStore` (`src/backend/Jmac.Api/Local/LocalClientSecretStore.cs`): generates a 32-byte random secret into `server/local-client.key` protected with DPAPI `CurrentUser` on Windows (0600 on Unix), using atomic temp-file move serialized by `server/keys.lock`, and verifies Base64 secrets in constant time (`CryptographicOperations.FixedTimeEquals`). Added `System.Security.Cryptography.ProtectedData` `9.0.18` (MIT, official Microsoft package) to `Directory.Packages.props` and `Jmac.Api.csproj`.
- Implemented `LocalTokenIssuer` (`src/backend/Jmac.Api/Auth/LocalTokenIssuer.cs`): stores a persistent 32-byte HMAC-SHA256 signing key in `server/token-signing.key` protected by `IDataProtector`, issues 12-hour JWTs with issuer `http://127.0.0.1/local`, audience `api://jmac-local` (or `Auth:Audience` if configured), and subject `local|owner`.
- Implemented `LocalIdentityInitializer` (`src/backend/Jmac.Api/Local/LocalIdentityInitializer.cs`): creates keys and provisions the `local|owner` user on first start with `Environment.UserName` (fallback `"Local User"`) via `UserProvisioning.EnsureUserAsync` (which handles concurrent first-start unique index races).
- Implemented `POST /api/v1/local/token` (`src/backend/Jmac.Api/Local/LocalIdentityExtensions.cs`): exchanges a valid secret for a 12 h owner token; refuses invalid/missing/malformed secrets with RFC 9457 Problem Details 401 (`code: invalid_local_secret`).
- Added 11 integration tests in `tests/Jmac.Api.IntegrationTests/LocalIdentityTests.cs` (booting the real API in `Local` with no Entra or test-token overrides) and exposed `ApiFactory.BlobsConnectionString`.

### Decisions
- `server/local-client.key` uses `ProtectedData` (`CurrentUser`) directly (not ASP.NET Core Data Protection) so the plain `net10.0` desktop app (LE-13) and MCP server (LE-15) can read it without hosting Data Protection. `server/token-signing.key` is API-only and protected by the Data Protection key ring in `server/keys`.
- First-start key creation is serialized via a short-lived cross-process lock file (`server/keys.lock`) + atomic temp-file move (`overwrite: false`) so parallel first starts converge on one Data Protection key ring, one `token-signing.key`, and one `local-client.key`.
- `packages/api-client/openapi.json` stays unchanged because `MapLocalIdentityEndpoints` is mapped only in `Local`.

### Sabotage proofs
1. **Persistent signing key** (`LocalTokenIssuer.cs` — removed `if (File.Exists(options.TokenSigningKeyPath))` load branch so every start generated a fresh random key):
   - `LocalIdentityTests.Token_still_works_after_api_restart` failed at `tests/Jmac.Api.IntegrationTests/LocalIdentityTests.cs:126` (`Expected: OK, Actual: Unauthorized`). Restored → passed.
2. **Constant-time secret verification** (`LocalIdentityExtensions.cs` — bypassed `secretStore.VerifySecret(request.Secret)` in `ExchangeTokenAsync`):
   - `LocalIdentityTests.Wrong_or_malformed_secret_is_refused_with_401` (4 cases) failed at `LocalIdentityTests.cs:144` (`Expected: Unauthorized, Actual: OK`).
   - `LocalIdentityTests.Secret_with_one_flipped_bit_is_refused_with_401` failed at `LocalIdentityTests.cs:160` (`Expected: Unauthorized, Actual: OK`). Restored → passed.
3. **Development endpoint absent in `Local`** (`DevelopmentSignIn.cs` — allowed `IsEnvironment("Local")` in `DevelopmentSignIn.IsEnabled`):
   - `LocalIdentityTests.Development_endpoint_is_absent_in_local_environment` failed at `LocalIdentityTests.cs:60` (`Expected: NotFound, Actual: OK`). Restored → passed.

### Local checks
- `dotnet format --verify-no-changes` ✔
- `dotnet build -c Release` ✔ (0 warnings, 0 errors)
- `pnpm turbo run build test lint` ✔ (15/15)
- `dotnet test -c Release --no-build`:
  - `Jmac.Api.IntegrationTests` ✔ (including all 11/11 `LocalIdentityTests`; 1 skipped live Gemini eval)
  - `Jmac.ArchitectureTests` ✔
  - `Jmac.SharedKernel.Tests` ✔
  - `Jmac.Desktop.Core.Tests` ✔
  - `Jmac.Desktop.Infrastructure.IntegrationTests` ✔ (1 skipped live Claude Code)
  - `Jmac.Mcp.IntegrationTests` ✔ (1 skipped Windows symlink without developer mode)
  - `Jmac.PdfRenderer.IntegrationTests` ✖ (5 failed — pre-existing environment issue: Playwright Chromium browser not installed on this machine; unrelated to LE-07)

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (claude)

Read: task, log, `git diff main...HEAD` (c9e2431). Scope and definition of done are met except finding 1. Logic of the token exchange, the constant-time compare, the Development endpoint staying Development-only, the parallel first start and the persistent key look right.

1. [important] src/backend/Jmac.Api/Local/LocalClientSecretStore.cs:80 and src/backend/Jmac.Api/Auth/LocalTokenIssuer.cs:85 — a key file that cannot be decrypted stops the API from ever starting. Scenario: the user reinstalls Windows (or moves to another account/PC) and restores the data folder from a backup — DPAPI `CurrentUser` and the Data Protection key ring (DPAPI-protected) belong to the old profile, so `Unprotect` throws `CryptographicException` in `LocalIdentityInitializer` before Kestrel starts; the desktop app (LE-12) would get a crash loop and the user's data is unreachable although it is intact. Reproduced against the built API in `Local` with a temp data folder: (a) garbage in `server/local-client.key` → `Unhandled exception. System.Security.Cryptography.CryptographicException: Parametr jest niepoprawny.`; (b) garbage in `server/token-signing.key` → `CryptographicException: The provided payload cannot be decrypted…`; (c) `server/keys/*.xml` deleted, files intact → `CryptographicException: The key {…} was not found in the key ring`. These secrets are regenerable (losing them only invalidates tokens; desktop and MCP re-read the client secret), so: on `CryptographicException` (or a wrong length) move the file aside (`<name>.unreadable-<utc>`), log a warning without the content, create a new one. Tests: each of (a), (b), (c) → the API starts, the new secret is exchanged for a token that works, a token from before is refused; sabotage-check one of them. This matters for plan 06 §3.1 / AGENTS.md rule 11 (backups and restore).
2. [nit] tests/Jmac.Api.IntegrationTests/LocalIdentityTests.cs:181 — `Token_signed_by_another_key_is_refused` never shows that host B accepts its own token, so it also passes when B refuses everything. Seen while sabotaging: a `SignatureValidator` that broke all tokens left this test green (3 other tests caught it). Add a positive control: B's own token → 200.
3. [nit] No test that an expired token is refused (12 h lifetime). Setting `ValidateLifetime = false` would go unnoticed. A `FakeTimeProvider` on the issuer (or a token built with past `Expires` and the real key read through the store) covers it.
4. [nit] Directory.Packages.props:29 — `System.Security.Cryptography.ProtectedData` 9.0.18 while the rest of the platform packages are on 10.0.15; use the 10.0 line.
5. [question] src/backend/Jmac.Api/Local/LocalOptions.cs:28 duplicates `DesktopPaths.DefaultDataDirectory`, and the client-secret file format (DPAPI `CurrentUser` over 32 raw bytes, Base64 in the request) lives in an internal API class. LE-13 (desktop) and LE-15 (MCP) need exactly the same path rule and reader. Both projects already reference `Jmac.SharedKernel`: move the path rule and a small `LocalClientSecret` reader there now (one source of truth), or add it to LE-13's scope? Either is fine; say which.
6. [nit] src/backend/Jmac.Api/Local/LocalClientSecretStore.cs:47/57 — off Windows the secret and the signing key are stored unencrypted (0600) and the key ring unprotected, while AGENTS.md rule 4 says Keychain on macOS. macOS is out of scope for now (plan 06 Q3); record it as a known gap (a line in plan 06 §10 or a todo task) so it is not forgotten.

Checks (in C:\dev\jmac-wt\LE-07): `dotnet format --verify-no-changes` ✔ · `dotnet build -c Release` ✔ (0 warnings) · `dotnet test -c Release` ✔ 769 total, 766 passed, 0 failed, 3 skipped (live Gemini, live Claude Code, symlinks without developer mode; the PDF renderer tests passed here after the web build) · `pnpm turbo run build test lint` ✔ 15/15.
Sabotage repeated: `LocalTokenIssuer` generating a fixed all-zero key instead of a random one → `Token_signed_by_another_key_is_refused` failed at LocalIdentityTests.cs:181 (Expected Unauthorized, Actual OK); restored with `git checkout -- src`, rebuilt, nothing left changed in the worktree.

Status → repair (finding 1).

### Author response to round 1 (gemini, commit `309ebeb`)
1. → fixed in `309ebeb`: both `LocalClientSecretStore` and `LocalTokenIssuer` now catch `CryptographicException` (and reject unexpected decrypted byte lengths != 32), move the unreadable file aside to `<name>.unreadable-<utc>Z`, log a warning without any key/secret content, and regenerate a fresh 32-byte key (recreating the Data Protection key ring automatically when `server/keys/*.xml` is missing). Added 3 tests (`Corrupted_client_key_is_moved_aside_and_regenerated_on_start`, `Corrupted_token_signing_key_is_moved_aside_and_regenerated_on_start`, `Missing_data_protection_key_ring_regenerates_signing_key_on_start`). Sabotage: removed `catch (CryptographicException)` in `LocalTokenIssuer.TryLoadExistingKey` → both signing-key/key-ring recovery tests failed with `CryptographicException`; restored → passed.
2. → fixed in `309ebeb`: added positive control in `Token_signed_by_another_key_is_refused` asserting host B accepts its own token (`200 OK`).
3. → fixed in `309ebeb`: added `Expired_token_is_refused_with_401`. Sabotage: set `ValidateLifetime = false` in `LocalIdentityExtensions.cs` → test failed at `LocalIdentityTests.cs:230` (`Expected: Unauthorized, Actual: OK`); restored → passed.
4. → fixed in `309ebeb`: upgraded `System.Security.Cryptography.ProtectedData` from `9.0.18` to `10.0.15` in `Directory.Packages.props`.
5. → added to `LE-13`'s scope (`docs/plans/tasks/LE-13-desktop-local-sign-in.md`) to keep `LE-07` within its file scope; `LE-13` will extract `DefaultDataDirectory` and a shared `LocalClientSecret` reader into `Jmac.SharedKernel` for API, desktop, and MCP.
6. → recorded in `docs/plans/06-local-edition.md` §10 Risks (macOS row) so Keychain protection for `local-client.key` and the Data Protection key ring is tracked when macOS support is built.

Re-checked after `309ebeb`: `dotnet format --verify-no-changes` ✔ · `dotnet build -c Release` ✔ (0 warnings, 0 errors) · `pnpm turbo run build test lint` ✔ (15/15) · `dotnet test -c Release --no-build` ✔ 765 passed / 3 skipped across all suites including 15/15 `LocalIdentityTests` (the 5 `Jmac.PdfRenderer.IntegrationTests` still cannot launch Playwright Chromium in this shell environment; unrelated to LE-07).

## Review round 2 (claude)

Read: the author's answers and `git diff c9e2431..309ebeb`. Every round 1 finding is handled:
1. ✔ `LocalClientSecretStore` and `LocalTokenIssuer` catch `CryptographicException` and a wrong length, move the file aside (`<name>.unreadable-<utc>Z`), log a warning without the content and create a new key; three tests cover the client key, the signing key and a lost key ring. Sabotage repeated on the other half: the client-key catch disabled (`catch (CryptographicException) when (path.Length < 0)`) → `Corrupted_client_key_is_moved_aside_and_regenerated_on_start` failed with `CryptographicException: Parametr jest niepoprawny.`; restored.
2. ✔ positive control added (host B accepts its own token). 3. ✔ expired-token test. 4. ✔ ProtectedData 10.0.15. 5. ✔ moved into LE-13's scope (checked in its task file). 6. ✔ recorded in plan 06 §10 (macOS row).

Notes, not blocking:
- [nit] A transient `IOException` while reading a key file (antivirus holding it) still stops the start-up; acceptable, the desktop host (LE-12) retries.
- [nit] After LE-06 and LE-07 are both merged, Data Protection is configured twice (LE-07 under `Local:DataDirectory/server/keys`, LE-06 under the parent of the storage root); both resolve to `<data>/server/keys` with the same application name by default, so they agree — but whoever merges second should keep one setup.

Checks (C:\dev\jmac-wt\LE-07 at 309ebeb): `dotnet format --verify-no-changes` ✔ · `dotnet build -c Release` ✔ 0 warnings · `dotnet test -c Release` ✔ 773 total, 770 passed, 0 failed, 3 skipped (live Gemini, live Claude Code, symlinks without developer mode; PDF renderer tests pass here) · `pnpm turbo run build test lint` ✔ 15/15. Worktree left clean.

Status → done.
