---
id: LE-29
title: "Open web app" and the pairing code work when the API serves the web app
status: done
author: claude
reviewer: gemini
depends_on: [LE-27]
blocked_by: []
branch: fix/local-tickets-with-web-app
worktree: C:\dev\jmac-wt\LE-29
files: [src/backend/Jmac.Api/WebApp/**, src/backend/Jmac.Api/Local/LocalClientPairing.cs, src/desktop/Jmac.Desktop.Infrastructure/LocalApi/LocalAdminClient.cs, tests/Jmac.Api.IntegrationTests/**, tests/Jmac.Desktop.Infrastructure.IntegrationTests/**]
estimate: 0.5d
round: 0
merged: 82e5754
blocked_reason: 
---

# LE-29 — "Open web app" and the pairing code work when the API serves the web app

Plan: [06-local-edition.md](../06-local-edition.md) §6, §9. Common definition of done: [README](README.md#common-definition-of-done-every-task).

Found on the owner's computer with the installed 0.3.0 (25.11.2026): **Open web app** shows "The web app could not be opened right now".

## What was found

- The owner's desktop log has six 404 answers to `ILocalAdminApi` calls (13:10–13:15).
- Confirmed by the owner for the second endpoint too: **Connect the browser extension** in Settings shows "Nie udało się utworzyć kodu parowania" (25.11.2026).
- `POST /api/v1/local/tickets` and `POST /api/v1/local/pairing-codes` **without a body** answer 404 when the API serves the web app. Reproduced on the published 0.3.0 `Jmac.Api.exe` with an empty data folder and no token (the right answer is 401):

  | Request | with the web app | without it (`WebApp:RootPath` without `index.html`) |
  |---|---|---|
  | `tickets`, no body | **404** | 401 |
  | `pairing-codes`, no body | **404** | 401 |
  | both, JSON body `{}` | 401 | 401 |
  | `backups`, no body (no request body parameter) | 401 | 401 |

- Likely cause: both endpoints take an optional JSON body, so for a request without a content type routing prefers `MapFallback` (`WebAppHosting.cs:60`), which answers 404 to every non-GET request. `ILocalAdminApi` (`LocalAdminClient.cs`) sends no body.
- Not caught by tests: `LocalBackupRestoreTests` (desktop client) runs against an API without the web app, and the API tests send a JSON body.
- Consequence: the web app cannot be signed in to and the browser extension cannot be paired in 0.3.0. From the tray, the failed ticket falls back to opening the page signed out.

## Goal

**Open web app** (settings and tray) signs the browser in, and the pairing code is created, in the installed app.

## Scope

- The web app's fallback never takes part in matching `/api` requests (for example only GET and HEAD, and not under the reserved paths). An unknown `/api` address stays an API 404, for every method; other 404/405 behaviour covered by existing tests is unchanged.
- The desktop client sends a JSON body (`{}` or the client's name) to both endpoints, so a newer desktop also works with an older API.
- Check every other endpoint with an optional body for the same problem.

## Definition of done (besides the common one)

- API integration test with the web app served (a temp `wwwroot` with `index.html`): both endpoints without a body answer 401 without a token and 200 with the owner's; with a body too; an unknown `/api` address answers 404 to GET and POST. Sabotage: the old fallback makes it fail.
- Desktop integration test: `ILocalAdminClient` creates a ticket and a pairing code against a real API process that serves the web app, and the ticket is exchanged for a browser token. Sabotage of the fix in the Log.
- A packaged build (`desktop-release.ps1`) in a temp data folder: the request answers 200 with the owner's token.
- Manual check by the owner after installing the next version: **Open web app** opens the page signed in; the extension pairs with the code.

## Log (author)

- Commit `0c4b987` on `fix/local-tickets-with-web-app`.
- **Reproduced first** by tests on the unfixed code: 404 instead of 401 for `tickets`, `pairing-codes` and also `settings/ai/test` (the third endpoint with an optional body) when the API serves the web app; `DELETE /api/v1/me` and `POST /api/v1/cvs` without a body answered 404 instead of 405 and 401; the desktop client got "The API refused the request (404)".
- **Fix:** the web app's pages are no endpoint any more. `UseWebAppPages` (middleware after the rate limiter) answers GET/HEAD with `index.html` only when routing found no endpoint, the path is not reserved and has no file extension; everything else goes on, so the API's own 401/404/405 stay. The desktop client sends a JSON body to both endpoints.
- **Security:** `LocalNetworkTests` loses `* /{*path:nonfile}` from the anonymous endpoints (pages are not an endpoint); a new test keeps pages and files behind the Host and Origin rules.
- **Tests:** `LocalClientPairingTests` (3 endpoints, with and without the web app), `WebAppTests` (other methods, HEAD), `LocalNetworkTests`, `LocalAdminClientTests` (bodies), `LocalEditionStartTests.Opens_the_web_app_and_pairs_the_extension…` (real API process with a web app: ticket, exchange, pairing code).
- **Sabotage** (each compiled, restored):
  - S1 the old fallback endpoint → 6 failures (3 endpoints with the web app, 2 of `Other_methods_get_the_apis_own_answer`, the anonymous list)
  - S1b the old fallback and no body from the desktop → `LocalAdminClientTests`, `LocalEditionStartTests.Opens_the_web_app…`
  - S2 pages under reserved prefixes → `Addresses_of_the_api…` (5), HEAD
  - S3 pages for every method → `Other_methods_never_get_the_page`
  - S4 pages where the API has an endpoint → `The_api_keeps_answering…`, `A_file_goes_through_signed_links…` and others
  - S5 pages for missing files → `A_missing_asset…`
  - S6 pages before the Host and Origin rules → `The_web_apps_pages_and_files_are_behind…("/editor")`
- **Packaged API** (`desktop-release.ps1 -SkipPack`, temp data folder, owner's token): both endpoints without a body: 401 anonymous, 200 owner; with `{}` 200; ticket exchanged, browser token accepted by `/me`; `/signin` 200; unknown API address 404 for GET and POST; missing asset 404.
- **Local checks:** `dotnet format` (both solutions), Release builds (0 warnings), OpenAPI unchanged, `pnpm turbo run build test lint` 15/15. `dotnet test`: 937 passed, 3 skipped, **1 failed**: the MCP teardown flake (`jmac.db` in use; not touched here, passed 2/2 alone) → LE-30.
- **For the merge:** conflicts with LE-28 in `LocalEditionStartTests.cs` only (both add a test at the same place: keep both).
- **For the owner after installing:** "Open web app" signs the browser in; the extension pairs with the code.

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (gemini)

Reviewed `0c4b987` (`git diff main...HEAD`, 9 files, clean merge with `main` via `git merge-tree --write-tree`, zero hygiene/attribution issues).

- **Architecture & security**:
  - Replacing `MapFallback` with `UseWebAppPages()` middleware (placed after `UseLocalNetwork()` and `UseRateLimiter()`) cleanly removes SPA fallback from Minimal API endpoint matching so optional-body POST endpoints (`/api/v1/local/tickets`, `/api/v1/local/pairing-codes`, `/api/v1/local/settings/ai/test`) and 405/401/404 responses are never shadowed.
  - SPA pages and static files remain behind Host and Origin checks (verified by `LocalNetworkTests.The_web_apps_pages_and_files_are_behind_the_host_and_origin_rules`).
  - `LocalAdminClient` always sends a JSON body (`LocalClientRequestDto`, registered in `DesktopInfrastructure.cs` source-generated JSON context) for backward compatibility with 0.3.0.
- **Local checks**:
  - `dotnet format --verify-no-changes` (`JustMakeAwsomeCv.slnx` and `Jmac.Desktop.slnx`) — OK.
  - `dotnet build -c Release` (both solutions) — 0 warnings, 0 errors.
  - `dotnet test -c Release --no-build --max-parallel-test-modules 3` — 937 passed, 3 skipped, 1 unrelated failure (`InstalledBrowserPdfTests.Disposing_while_the_idle_timer_waits_leaves_nothing_running_and_throws_nothing`: `AggregateException(Win32Exception)` from `Process.Kill(entireProcessTree: true)` on an Edge child process; not touched by this branch). All `LE-29` tests (`LocalClientPairingTests`, `WebAppTests`, `LocalNetworkTests`, `LocalAdminClientTests`, `LocalEditionStartTests`) passed.
  - `pnpm turbo run build test lint` — 15/15 passed.
- **Sabotage repeated (S2)**: replaced `ReservedPrefixes` with `["/never-matches"]` in `WebAppHosting.cs:31` → all 5 cases of `WebAppTests.Addresses_of_the_api_that_match_nothing_stay_api_errors` failed (`Expected: NotFound, Actual: OK`, exit code 2); restored via `git checkout --`, 5/5 passed, worktree clean.

No findings. Verdict: **done**. Manual check by the owner remains after installing the next release.

Post-merge (owner's merge, claude): one full check on `main` `82e5754` with LE-28 and LE-29 — format, both Release builds, pnpm 15/15, 958 passed / 0 failed / 3 skipped. The conflict in `LocalEditionStartTests.cs` was resolved by keeping both tests.
