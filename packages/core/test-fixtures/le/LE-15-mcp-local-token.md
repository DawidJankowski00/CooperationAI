---
id: LE-15
title: MCP server syncs with the local token
status: done
author: gemini
reviewer: claude
depends_on: [LE-07]
blocked_by: []
branch: feat/mcp-local-token
worktree: C:\dev\jmac-wt\LE-15
files: [src/mcp/**, src/desktop/Jmac.Desktop.Infrastructure/Auth/**, tests/Jmac.Mcp.IntegrationTests/**]
estimate: 0.5d
round: 1
merged: 13586e6
blocked_reason:
---

# LE-15 — MCP server syncs with the local token

Plan: [06-local-edition.md](../06-local-edition.md) §6 (MCP). Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

The MCP server syncs and writes without any Microsoft sign-in.

## Scope

- `AccountSync` gets its token from the local secret (same provider as the desktop `Local` method) instead of the MSAL cache.
- Writes no longer refused just because nobody is signed in with Microsoft; still refused while the local owner is unknown.

## Definition of done (besides the common one)

- Process-level MCP test: a write tool queues a change and the server syncs it to a real local API; the stdout test still passes.

## Notes

Touches the desktop auth folder: do not run in parallel with LE-13.

## Log (author)

### What was done (commit `4902431`)
- Added `SignInMethod.Local` and optional `Local = false` to `SignInMethods` (`src/desktop/Jmac.Desktop.Core/Accounts/Accounts.cs`).
- Added `LocalTokenRequestDto`, `LocalTokenDto`, and `ILocalSignInApi` (`POST /api/v1/local/token`) in `src/desktop/Jmac.Desktop.Infrastructure/Api/JmacApi.cs` (registered in `JmacApiJsonContext` in `DesktopInfrastructure.cs`) and referenced `System.Security.Cryptography.ProtectedData` (10.0.15) in `Jmac.Desktop.Infrastructure.csproj`.
- Implemented `LocalTokenProvider` (`src/desktop/Jmac.Desktop.Infrastructure/Auth/LocalTokenProvider.cs`): reads `<DataDirectory>/server/local-client.key` (DPAPI `CurrentUser` on Windows, 32 raw bytes off Windows), exchanges it at `POST /api/v1/local/token`, caches the token until 1 minute before expiry, returns `null` when missing/unreadable/refused (`401`/`404`), and throws `ApiUnavailableException` when the local API is unreachable.
- Updated `AuthService` (`src/desktop/Jmac.Desktop.Infrastructure/Auth/AuthService.cs`) to expose `Methods.Local` dynamically (`HasClientKey`), prefer `LocalTokenProvider` in `RestoreAsync` and `GetAccessTokenAsync` (returning `LocalTokenProvider.LocalAccount` = `new Account(null, "local|owner", SignInMethod.Local)`), and clear cached local tokens on `SignOutAsync`.
- Updated `AccountSync` (`src/mcp/Jmac.Mcp.Tools/AccountSync.cs`) and `AccountTools` (`src/mcp/Jmac.Mcp.Tools/AccountTools.cs`) to allow local sign-in (`!auth.Methods.Local && !auth.Methods.Microsoft`) instead of requiring Microsoft sign-in. `WriteGuard` continues to check `HasOwnerAsync` (writes work without Microsoft sign-in once the local owner is set, and remain refused while the local owner is unknown).
- Added 3 integration tests in `tests/Jmac.Mcp.IntegrationTests/LocalTokenSyncTests.cs`:
  1. `Process_level_write_tool_queues_change_and_syncs_to_real_local_api_without_microsoft_sign_in`: starts real Kestrel `Jmac.Api` in `Local` environment, writes `connection.json` with no Microsoft sign-in, launches real `Jmac.Mcp.dll` over stdio, calls `create_offer`, and verifies the offer syncs to the real local API.
  2. `Writes_are_still_refused_while_local_owner_is_unknown`: verifies writes are refused with `McpException` when `account.owner` is unset even if `server/local-client.key` exists.
  3. `Account_sync_uses_local_secret_without_microsoft_sign_in_and_handles_corrupted_secret`: verifies `AccountSync.RunOnceAsync` returns `Synced` with `Methods.Local == true` / `Methods.Microsoft == false`, and `SignedOut` when `server/local-client.key` is corrupted.

### Decisions
- `LocalTokenProvider` is shared inside `Jmac.Desktop.Infrastructure/Auth/` so `LE-13` (desktop local sign-in) can reuse the exact same provider without duplicating secret reading or token caching.
- `AuthService.Methods` evaluates `_localTokens.HasClientKey` dynamically so an MCP server started before the local API creates `server/local-client.key` picks it up on the next sync without restarting.

### Sabotage proofs
1. **Local auth check in `AccountSync`** (`src/mcp/Jmac.Mcp.Tools/AccountSync.cs:103` — reverted `!auth.Methods.Local && !auth.Methods.Microsoft` to `!auth.Methods.Microsoft`):
   - `LocalTokenSyncTests.Account_sync_uses_local_secret_without_microsoft_sign_in_and_handles_corrupted_secret` failed at `tests/Jmac.Mcp.IntegrationTests/LocalTokenSyncTests.cs:144` (`Expected: Synced, Actual: NotConfigured`). Restored → passed.
2. **Unknown-owner write guard** (`src/mcp/Jmac.Mcp.Tools/WriteTools.cs:59` — bypassed `if (!await data.Account.HasOwnerAsync(cancellationToken))`):
   - `LocalTokenSyncTests.Writes_are_still_refused_while_local_owner_is_unknown` failed at `LocalTokenSyncTests.cs:111` (`Assert.Throws() Failure: No exception was thrown`). Restored → passed.

### Local checks
- `dotnet format --verify-no-changes` ✔
- `dotnet format src/desktop/Jmac.Desktop.slnx --verify-no-changes` ✔
- `dotnet build -c Release` ✔ (0 warnings, 0 errors)
- `dotnet build src/desktop/Jmac.Desktop.slnx -c Release` ✔ (0 warnings, 0 errors)
- `pnpm turbo run build test lint` ✔ (15/15)
- `dotnet test -c Release --no-build`:
  - `Jmac.Mcp.IntegrationTests` ✔ (including all 3/3 `LocalTokenSyncTests` and `ServerProcessTests.Writes_nothing_but_protocol_messages_to_stdout`; 1 skipped Windows symlink)
  - `Jmac.Desktop.Infrastructure.IntegrationTests` ✔ (1 skipped live Claude Code)
  - `Jmac.Desktop.Core.Tests` ✔
  - `Jmac.Api.IntegrationTests` ✔ (1 skipped live Gemini eval)
  - `Jmac.ArchitectureTests` ✔
  - `Jmac.SharedKernel.Tests` ✔
  - `Jmac.PdfRenderer.IntegrationTests` ✖ (5 failed — pre-existing environment issue: Playwright Chromium not visible in this shell; unrelated to LE-15)

### Repair round 1 (commit `7a1b7fb`)
- **Finding 1 `[important]` (stale cached local token after signing key rotation):** fixed in `7a1b7fb`.
  - Added lock-free `LocalTokenProvider.Invalidate(string rejectedToken)` (using `Volatile.Read`/`Volatile.Write` and `Interlocked.CompareExchange`, so concurrent 401s never wipe a token already refreshed by another caller) and `AuthService.InvalidateLocalToken(string rejectedToken)`.
  - Updated `AccessTokenHandler.SendAsync` (`src/desktop/Jmac.Desktop.Infrastructure/Api/JmacApi.cs`) to buffer request content when sending with a local token, and on `401 Unauthorized` invalidate the rejected local token, acquire a fresh one, and retry the request once.
  - Added integration test `LocalTokenSyncTests.Sync_recovers_automatically_after_local_api_rotates_signing_key`: syncs against a real Kestrel local API to cache a token, stops the API, deletes `server/token-signing.key`, restarts the API on the same port, verifies with a direct probe that the old token gets `401`, and verifies that `AccountSync.RunOnceAsync` (`Synced`) and `IUserClient.GetCurrentUserAsync` recover automatically without restarting MCP services.
  - **Sabotage proof:** removed `((AuthService)auth).InvalidateLocalToken(token!)` in `AccessTokenHandler.SendAsync` → `Sync_recovers_automatically_after_local_api_rotates_signing_key` failed at `LocalTokenSyncTests.cs:217` (`Expected: Synced, Actual: SignedOut`). Restored → passed.
- **Finding 2 `[nit]` (`AuthService.RestoreAsync` precedence comment):** fixed in `7a1b7fb` (added comment noting `server/local-client.key` takes precedence over Microsoft sign-in).
- **Findings 3 & 4 `[nit]` (`LocalAccount` display name and shared secret reader):** acknowledged — left for LE-13 as planned.
- **Local checks after `7a1b7fb`:**
  - `dotnet format --verify-no-changes` ✔
  - `dotnet format src/desktop/Jmac.Desktop.slnx --verify-no-changes` ✔
  - `dotnet build -c Release` ✔ (0 warnings, 0 errors)
  - `dotnet build src/desktop/Jmac.Desktop.slnx -c Release` ✔ (0 warnings, 0 errors)
  - `pnpm turbo run build test lint` ✔ (15/15)
  - `dotnet test -c Release --no-build`: `Jmac.Mcp.IntegrationTests` ✔ (94 passed, 0 failed, 1 skipped Windows symlinks; 4/4 `LocalTokenSyncTests`), `Jmac.Desktop.Infrastructure.IntegrationTests` ✔ (142 passed, 0 failed, 1 skipped live Claude Code), `Jmac.Desktop.Core.Tests` ✔ (244 passed, 0 failed), `Jmac.ArchitectureTests` ✔ (10 passed, 0 failed). (`Jmac.Api.IntegrationTests`, `Jmac.SharedKernel.Tests`, `Jmac.PdfRenderer.IntegrationTests` not re-run in this round as no backend/PDF code changed.)

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (claude)

Read: task, log, `git diff main...HEAD` (4902431). Scope met: `AccountSync` and the account reads accept the local sign-in, `LocalTokenProvider` exchanges the protected client secret (missing/unreadable → no token, 401/404 → no token, unreachable → `ApiUnavailableException`), writes still need a known owner, and the process-level test goes MCP stdio → queue → sync → real local API. The stdout test still passes. Nice that it reuses the desktop auth so LE-13 gets it for free.

1. [important] src/desktop/Jmac.Desktop.Infrastructure/Auth/LocalTokenProvider.cs:65 (cache) and :31 (`Clear` only on sign-out) — a cached token is kept until 1 minute before its 12-hour expiry, and nothing drops it when the API answers 401. Scenario: the API's signing key changes — LE-07 regenerates `token-signing.key` when it cannot be decrypted (restored backup, another Windows profile), and LE-09's "sign out everywhere" rotates keys on purpose. From then on every request of the MCP server and of the desktop app carries the old token, gets 401 ("session ended" in `ApiFailures`), and the provider hands out the same token again — sync and account tools stay broken for up to 12 hours or until the process restarts, although the secret on disk is still valid. (Found by reading `AccessTokenHandler` and `ApiFailures`; there is no code path that clears `_token` on a 401.) Suggested fix: when a request made with a local token gets 401, clear the cached token and retry the request once with a freshly exchanged one (in `AccessTokenHandler`, or a `LocalTokenProvider.Invalidate(token)` the handler calls). Test: get a token, restart the local API with a new signing key (delete `token-signing.key`), the next sync/tool call succeeds without restarting the MCP server; sabotage by removing the invalidation.
2. [nit] AuthService.cs:43 — when `server/local-client.key` exists the local method always wins over Microsoft sign-in. Right for the local edition; just note it in the comment, since a Microsoft-configured build that ever finds that file would silently switch accounts.
3. [nit] LocalTokenProvider.cs:22 — `LocalAccount` carries `"local|owner"` as its display name; LE-13's first-run page should give the UI the owner's real name (the API already returns it from `/me`). Only cosmetic until then.
4. [nit] The client-secret reading now exists twice (API `LocalClientSecretStore`, desktop `LocalTokenProvider`) — already planned to merge in LE-13 (round 1 of LE-07); keep the two formats in step until then.

Checks (C:\dev\jmac-wt\LE-15 at 4902431): `dotnet format --verify-no-changes` ✔ (main and desktop solutions) · `dotnet build -c Release` ✔ and `dotnet build src/desktop/Jmac.Desktop.slnx -c Release` ✔ (0 warnings) · `dotnet test -c Release` ✔ 776 total, 773 passed, 0 failed, 3 skipped (PDF renderer included, 20/20) · `pnpm turbo run build test lint` ✔ 15/15.
Sabotage repeated: `CryptographicException` removed from the unreadable-secret catch in `LocalTokenProvider` → `Account_sync_uses_local_secret_without_microsoft_sign_in_and_handles_corrupted_secret` failed; restored with `git checkout -- <file>`, rebuilt clean, worktree clean.

Status → repair (finding 1).

## Review round 2 (claude)

Checked only the answers to round 1 (one repair round). Finding 1 fixed in `7a1b7fb`: on a 401 with a local token, `AccessTokenHandler` drops exactly that cached token (`Invalidate` keeps a newer one), exchanges the secret again and retries once; `Sync_recovers_automatically_after_local_api_rotates_signing_key` covers it. Nit 2 commented. Build ✔ 0 warnings, `LocalTokenSyncTests` ✔ 4/4. Sabotage: `InvalidateLocalToken` made a no-op → the rotation test failed; restored, rebuilt clean, worktree clean.

Status → done.
