---
id: LE-16
title: Extension: local build flavour and pairing
status: done
author: gemini
reviewer: claude
depends_on: [LE-09]
blocked_by: []
branch: feat/extension-local-pairing
worktree: C:\dev\jmac-wt\LE-16
files: [apps/extension/**]
estimate: 1d
round: 0
merged: 098e6fc
blocked_reason:
---

# LE-16 — Extension: local build flavour and pairing

Plan: [06-local-edition.md](../06-local-edition.md) §9 (extension), ADR 0051. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

The extension talks to the local API on any port after the user types the pairing code once.

## Scope

- Build mode `local`: host permission `http://127.0.0.1/*` (any port), no `identity` permission.
- Popup: pairing code + port → `POST /local/pair` → token in `chrome.storage.local`; options page: port, "Disconnect".
- 401 → "Connect again" in the popup; the offline queue keeps working.

## Definition of done (besides the common one)

- Unit tests (Vitest) for pairing and the API client; Playwright with the built extension against the real API in `Local` (pair → save an offer from a fixture page); LinkedIn rule 8 unchanged.

## Log (author)

Implemented on branch `feat/extension-local-pairing` (`b8d9610`):

- **Local build flavour** (`apps/extension/build-config.ts`, `wxt.config.ts`, `package.json`, `src/shared/config.ts`):
  - Added `auth: 'local'` (`build:local` via `wxt build --mode local-edition`, or `JMAC_AUTH=local`, avoiding Vite 8's reserved `"local"` mode name).
  - Local manifest grants `host_permissions: ["http://127.0.0.1/*"]` (any port) and drops the `identity` permission; LinkedIn content-script scope and rule 8 are untouched.
- **Pairing, token storage, dynamic port & 401 handling** (`src/shared/settings.ts`, `src/shared/messages.ts`, `src/background/auth.ts`, `src/background/api.ts`, `src/background/handler.ts`):
  - Added `localPort` (default `47820`, validated `1..65535`) to settings and dynamic origin rewriting in `api.ts` (reading `arrayBuffer()` for non-GET/HEAD requests so Chromium Fetch handles POST bodies cleanly across ports).
  - `localPairSignIn` posts to `POST http://127.0.0.1:<port>/api/v1/local/pair`, persists the 1-year token in `chrome.storage.local` (`auth.localSession`), and decodes the owner's display name/email from the JWT.
  - On 401, `invalidateToken()` clears the stored local token and sets `auth.localDisconnected` so `accountState()` reports `disconnected: true`; the offline queue (`save.ts`) stays intact.
- **Popup, Options & EN/PL i18n** (`src/ui/SignIn.tsx`, `src/popup/App.tsx`, `src/options/App.tsx`, `src/shared/i18n.ts`):
  - Popup/sidepanel `SignIn` prompts for pairing code + port (and shows "Connect again" / "Połącz ponownie" after a 401 disconnect); popup links target `http://127.0.0.1:<localPort>`.
  - Options page in local mode exposes the `Local API port` input and a `Disconnect` button.
- **Tests**:
  - Vitest + MSW (`apps/extension/test/local-pairing.test.tsx`, 4 tests): build config, pairing with custom port + `chrome.storage.local` persistence + dynamic port routing + 401 disconnect, offline queue retry when local API is unreachable, and "Connect again" UI.
  - Playwright E2E (`apps/extension/e2e/local-pairing.spec.ts`): ran against the real `Jmac.Api` in `Local` mode on port `47832` (`PLAYWRIGHT_CHANNEL=msedge`) with the built `.output/chrome-mv3-local-edition` extension — verified manifest (no `identity`, `http://127.0.0.1/*`), paired via popup, saved a JustJoinIT fixture offer through the side panel, and confirmed persistence via `GET /api/v1/offers` (1/1 passed in 9.1 s).
- **Sabotage proof**:
  - Disabled token removal & disconnected flag in `invalidateToken()` (`src/background/auth.ts`) → `pairs with code + custom port, stores token in local storage, routes API calls to that port and handles 401` failed (`Expected null, Received '<jwt>'`). Restored, green.
- **Local checks**:
  - Prettier: clean
  - `pnpm turbo run build test lint`: 15/15 tasks passed (`@jmac/extension`: 7/7 files, 68/68 tests)
  - `pnpm --filter @jmac/extension build:local`: passed (`.output/chrome-mv3-local-edition`)
  - Playwright E2E (`e2e/local-pairing.spec.ts` vs real `Local` API): 1/1 passed

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (claude)

Reviewed `b8d9610` (`git diff main...HEAD`, base `4e5b9da`). `pnpm turbo run build test lint --filter=@jmac/extension` 4/4 (7 files, 68 tests). The Playwright E2E needs a running local API and was not re-run here (the author's run: 1/1).

Checked: local builds drop `identity` and ask only for `http://127.0.0.1/*`; the token goes only to the configured port; the pairing request carries the extension origin, which the API compares with the `Origin` header (LE-09); a 401 or an expired token clears the token and shows "Connect again" while the offline queue keeps its offers; content scripts are untouched, so rule 8 (LinkedIn) is unchanged; no raw HTML.

Sabotage: `rewriteLocalOrigin` always calling the build-time origin (port setting ignored) → `pairs with code + custom port…` and `keeps the offline queue working in local mode…` fail. Restored, clean.

**Nits (no `important` finding):**
1. `options/App.tsx:40` "Disconnect" only forgets the token in the extension; the client stays active on the API until it is revoked from the desktop app (LE-14). Say so next to the button, so the user does not think the token is revoked.
2. The manifest rules (no `identity`, `http://127.0.0.1/*` only) are checked only by the env-gated E2E. A Vitest test of the `manifest` function in `wxt.config.ts` for the `local-edition` mode would guard them in every run.
3. `ui/SignIn.tsx:64` shows the raw error code ("invalid_pairing_code", "http_429"). Friendly EN/PL texts for a wrong/expired code and for too many attempts would help.

Verdict: **done**.
