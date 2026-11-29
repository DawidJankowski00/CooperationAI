---
id: LE-09
title: Browser tickets, extension pairing and client revocation
status: done
author: gemini
reviewer: claude
depends_on: [LE-07, LE-08]
blocked_by: []
branch: feat/local-tickets-and-pairing
worktree: C:\dev\jmac-wt\LE-09
files: [src/backend/Jmac.Api/Local/**, src/backend/Jmac.Modules.Identity/**, tests/Jmac.Api.IntegrationTests/Local*]
estimate: 1d
round: 0
merged: 1c56ecc
blocked_reason:
---

# LE-09 — Browser tickets, extension pairing and client revocation

Plan: [06-local-edition.md](../06-local-edition.md) §6, ADR 0047. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

The browser and the extension get their own revocable tokens without any password.

## Scope

- `POST /local/tickets` (owner token) → one-time ticket, 60 s; `POST /local/tickets/exchange` (anonymous, rate-limited) → browser token, 30 days.
- `POST /local/pairing-codes` (owner token) → 8-character code, 5 min, one use; `POST /local/pair` (anonymous, rate-limited, code + `chrome-extension://<id>` origin) → extension token, 1 year; the origin is registered for the Origin filter.
- Clients table (Identity module): id, kind, name/origin, created, last seen, revoked; every browser/extension token carries the client id and is refused once revoked.
- `GET /local/clients`, `DELETE /local/clients/{id}`, `POST /local/sign-out-everywhere` (revokes every browser and extension client).

## Definition of done (besides the common one)

- Tests: a ticket and a code work once and expire; a revoked client gets 401 at once; brute force is stopped by the limiter; a paired origin passes the Origin filter and an unpaired one does not.

## Log (author)

Implemented on branch `feat/local-tickets-and-pairing` (`3b60f28`):

- **Identity persistence**: added `LocalClient` (`LocalClientKind`: `Browser`, `Extension`; `Name`, `Origin`, `LastSeenAt`, `RevokedAt`, plus `Entity` `Id`/`CreatedAt`/`UpdatedAt`/`RowVersion`) to `IdentityDbContext` with EF Core SQLite migration `AddLocalClients` (`users_LocalClients` table + index on `RevokedAt`).
- **Tokens & owner-only guard**: extended `LocalTokenIssuer` with `ClientIdClaim` (`cid`), `ClientKindClaim` (`client_kind`), `BrowserTokenLifetime` (30 d), `ExtensionTokenLifetime` (365 d) and `IssueClientToken(...)`. Updated `LocalNetwork.OwnerOnlyPolicy` to reject any token carrying the `cid` claim so browser/extension tokens receive `403` on `/local/shutdown`, `/local/tickets`, `/local/pairing-codes`, `/local/clients`, `/local/clients/{id}`, and `/local/sign-out-everywhere`.
- **Origin filter & CORS for pairing**: extended `LocalOriginRegistry` with `Remove`, `Clear`, `ReplaceAll`, and `TryNormalizeExtensionOrigin` (`chrome-extension://<32 lowercase a-p>`). Updated `UseLocalNetwork()` and `CorsOptions` (`local-pairing` policy) so an unpaired Chrome extension can reach `POST`/`OPTIONS /api/v1/local/pair` before pairing while remaining blocked (`403 origin_not_allowed`) everywhere else.
- **Immediate revocation & startup hydration**: added `LocalOneTimeStore` (single-use 60 s tickets and 8-char 5 min pairing codes with SHA-256 + `CryptographicOperations.FixedTimeEquals`), `LocalClientStateStore` (O(1) active-client check in `JwtBearerEvents.OnTokenValidated` + 1-min throttled `LastSeenAt` updates), and hydrated both `LocalClientStateStore` and `LocalOriginRegistry` from `IdentityDbContext` in `LocalIdentityInitializer.InitializeAsync` so paired origins and active clients survive API restarts.
- **Endpoints** (`src/backend/Jmac.Api/Local/LocalClientPairing.cs`):
  - `POST /api/v1/local/tickets` (owner-only) & `POST /api/v1/local/tickets/exchange` (anonymous, `local-attempts` rate limit)
  - `POST /api/v1/local/pairing-codes` (owner-only) & `POST /api/v1/local/pair` (anonymous, `local-attempts` rate limit, `local-pairing` CORS)
  - `GET /api/v1/local/clients`, `DELETE /api/v1/local/clients/{id}`, `POST /api/v1/local/sign-out-everywhere` (owner-only)
- **Tests**: updated `LocalNetworkTests.AnonymousAllowlist` and added `tests/Jmac.Api.IntegrationTests/LocalClientPairingTests.cs` (6 integration tests covering single-use & expiry of tickets/codes with an adjustable `TimeProvider`, pairing origin persistence across API restart, immediate 401/403 on single revocation and sign-out-everywhere, 403 on owner-only endpoints for browser/extension tokens, and 429 rate limiting on brute force).
- **Sabotage proofs**:
  1. Bypassed `!clientState.IsActive(clientId)` in `LocalIdentityExtensions.cs` (`OnTokenValidated`) → `Revoking_a_client_rejects_its_token_and_extension_origin_immediately` and `Sign_out_everywhere_revokes_every_browser_and_extension_while_owner_token_keeps_working` failed (`Expected: Unauthorized, Actual: OK`).
  2. Removed the `!HasClaim(cid)` assertion from `LocalNetwork.OwnerOnlyPolicy` → `Browser_and_extension_tokens_cannot_call_owner_only_endpoints` failed (`Expected: Forbidden, Actual: OK`).
  Restored both guards; all tests pass.
- **Local checks**:
  - `dotnet format --verify-no-changes`: passed
  - `dotnet build -c Release`: passed (0 warnings, 0 errors)
  - `dotnet test -c Release`: `Jmac.Api.IntegrationTests` 287/288 passed (1 skipped live Gemini test), `Jmac.Mcp.IntegrationTests` 94/95 passed (1 skipped symlink test), `Jmac.Desktop.Core.Tests`, `Jmac.Desktop.Infrastructure.IntegrationTests`, `Jmac.SharedKernel.Tests`, `Jmac.ArchitectureTests` all passed (`Jmac.PdfRenderer.IntegrationTests` hits the known Playwright Chromium shell limitation)
  - `pnpm turbo run build test lint`: 15/15 tasks passed

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (claude)

Reviewed `3b60f28` (`git diff main...HEAD`, base `d5ee835`). `dotnet format --verify-no-changes` OK, `dotnet build -c Release` OK (0 warnings), `Jmac.Api.IntegrationTests` 287 passed / 1 skipped (live Gemini), `Jmac.ArchitectureTests` 10/10.

Checked against rule 10: the new anonymous endpoints (`/local/tickets/exchange`, `/local/pair`) are rate-limited and listed in `LocalNetworkTests`; everything else is owner-only, and client tokens (`cid`) are refused there. Tickets and codes are random (32 bytes / 40 bits), stored hashed, compared in constant time, single-use and short-lived. Revocation is checked on every request from memory and hydrated at start. Names and origins are length-limited.

Sabotage:
1. `/pair` open to any origin in the Origin filter (`LocalNetwork.cs`, `IsValidExtensionOrigin` → `origin.Length > 0`) → `Extension_pairing_code_works_once_…` fails. Restored.
2. A ticket/code not removed after use (`LocalClientPairing.cs`, `TryConsume`) → `Browser_ticket_works_once_…` and `Extension_pairing_code_works_once_…` fail. Restored, build green.

**Nits (no `important` finding):**
1. `PairExtensionAsync` (`LocalClientPairing.cs` ~line 330) takes the origin from the body when there is no `Origin` header, so a non-browser local caller holding a valid code can register any `chrome-extension://` id. The code is still required, so this is acceptable; a comment saying it is deliberate (tests, tools) would help.
2. One `local-attempts` bucket for all loopback callers: brute force on `/pair` also delays the desktop's own `/local/token` exchange for a minute. Acceptable locally; worth a sentence in plan 06 §5.
3. `LocalClient` is not `IUserOwned` (one owner per local install) — fine, but LE-04's architecture test allowlist should name it explicitly.

Verdict: **done**.
