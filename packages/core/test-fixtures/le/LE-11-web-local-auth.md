---
id: LE-11
title: Web app: local sign-in through a ticket
status: done
author: gemini
reviewer: claude
depends_on: [LE-09, LE-10]
blocked_by: []
branch: feat/web-local-auth
worktree: C:\dev\jmac-wt\LE-11
files: [apps/web/src/shared/auth/**, apps/web/src/**/signin*, apps/web/e2e/**]
estimate: 1d
round: 0
merged: 4e5b9da
blocked_reason:
---

# LE-11 — Web app: local sign-in through a ticket

Plan: [06-local-edition.md](../06-local-edition.md) §6 (web app). Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

The web app opened from the desktop app is signed in at once; guest mode still works without it.

## Scope

- `localAuth` `AuthProvider`: `/signin#ticket=…` → exchange → token in `localStorage` → fragment removed → return path.
- Expired or revoked token → a clear page "Open the web app from the desktop app" (EN/PL), no sign-in form.
- Build mode `local` selects it; MSAL and dev providers stay for the other modes until LE-24.

## Definition of done (besides the common one)

- Vitest + MSW for the provider; Playwright E2E against the real API in `Local`: ticket → signed in → offers list; reused ticket refused; accessibility check of the new page.

## Log (author)

Implemented on branch `feat/web-local-auth` (`77b3d49`):

- **`localAuth` provider** (`apps/web/src/shared/auth/localAuth.ts`, `types.ts`, `index.ts`, `vite.config.ts`):
  - Added `kind: 'local'` to `AuthService`, selected by `createAuthService` when `VITE_AUTH_MODE === 'local'`, `MODE === 'local'`, or `MODE === 'local-edition'` (MSAL and development providers stay untouched for other build modes).
  - Extracts `#ticket=...` from `window.location.hash`, strips the fragment immediately via `history.replaceState`, exchanges the one-time ticket via `POST /api/v1/local/tickets/exchange`, decodes the owner's `name`/`email` from the issued JWT, and persists `{ accessToken, expiresAt, clientId, user }` in `localStorage` (`jmac:auth:local`).
  - Rejects failed exchanges with `LocalTicketExchangeError`, clears expired/revoked tokens on `restore()`, `getToken()`, and `forget()`.
- **Local sign-in page & i18n** (`apps/web/src/features/account/SignInPage.tsx`, `apps/web/src/i18n/en.ts`, `apps/web/src/i18n/pl.ts`):
  - Exchanges a ticket on `/signin#ticket=...` and navigates to `safeReturnPath(redirect)` once signed in.
  - When signed out, expired, revoked, or when a ticket fails, displays the clear bilingual prompt ("Open the web app from the desktop app" / "Otwórz aplikację webową z aplikacji desktopowej") with no sign-in form, while keeping the "Continue without an account" (`/editor`) guest-mode link.
- **Tests**:
  - Vitest + MSW (`apps/web/src/shared/auth/localAuth.test.ts`, 7 tests): hash extraction, ticket exchange → storage → hash removal → redirect, valid/expired session restore, reused/expired ticket rejection, revoked token (401) in EN and PL, and build-mode provider selection.
  - Playwright E2E (`apps/web/e2e/local-edition.spec.ts`): ran against the real `Jmac.Api` in `Local` environment serving `apps/web/dist-local` (`PLAYWRIGHT_CHANNEL=msedge`): ticket minted via `/api/v1/local/token` + `/api/v1/local/tickets` → signed in on `/offers` with hash stripped; reused ticket refused with alert, no inputs, and 0 `@axe-core/playwright` accessibility violations (2/2 passed in 10.7 s).
- **Sabotage proofs**:
  1. Disabled `history.replaceState` in `stripUrlHash()` → `exchanges a ticket...` and `rejects a reused or expired ticket...` failed (`Expected '', Received '#ticket=...'`).
  2. Removed `clearStoredSession()` from `forget()` → `shows the desktop prompt in EN and PL when a stored token is revoked (401)` failed (`localStorage` still held the revoked token).
  Restored both; all tests pass.
- **Local checks**:
  - Prettier: clean
  - `pnpm turbo run build test lint`: 15/15 tasks passed (`@jmac/web`: 12/12 files, 117/117 tests)
  - `pnpm --filter @jmac/web build:local`: passed (`dist-local` built cleanly)
  - Playwright E2E (`e2e/local-edition.spec.ts` against real `Local` API): 2/2 passed (including `axe-core`)

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (claude)

Reviewed `77b3d49` (`git diff main...HEAD`, base `c6e03ef`). `pnpm turbo run build test lint --filter=@jmac/web` 4/4 (12 files, 117 tests). The Playwright E2E is gated by `E2E_LOCAL_EDITION_URL` / `E2E_LOCAL_CLIENT_SECRET` and was not re-run here (the author's run: 2/2 with axe).

Checked: the ticket is read from the fragment (never sent to a server), the fragment is removed before the exchange starts, the return path goes through `safeReturnPath`, local mode shows no form (only the desktop prompt and the guest link), 401 clears the stored token, MSAL and development providers are untouched for other modes. No HTML rendering of server data (rule 3).

Sabotage: `readStoredSession` without the expiry check → `restores a valid stored session and discards an expired one` fails. Restored, clean.

**Nits (no `important` finding):**
1. `localAuth.ts` `restore()`: when the fragment holds a ticket that fails (e.g. an old link opened again), the exception skips `readStoredSession()`, so a browser that still has a valid stored token shows the "open from the desktop app" page instead of staying signed in. Falling back to the stored session on `LocalTicketExchangeError` would be friendlier.
2. Every failed exchange shows "expired or already used", also for 429 (rate limit) and network errors; a separate text for 429 ("too many attempts, wait a minute") would avoid confusion.
3. The token lives in `localStorage` for 30 days (as the plan says); worth one sentence in plan 06 §5 that the CSP of LE-10 is the mitigation against script injection reading it.

Verdict: **done**.
