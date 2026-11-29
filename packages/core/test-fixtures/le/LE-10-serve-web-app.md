---
id: LE-10
title: Serve the web app from the API
status: done
author: claude
reviewer: gemini
depends_on: []
blocked_by: []
branch: feat/serve-web-app
worktree: C:\dev\jmac-wt\LE-10
files: [src/backend/Jmac.Api/Program.cs, src/backend/Jmac.Api/Jmac.Api.csproj, src/backend/Jmac.Api/WebApp*, apps/web/vite.config.*, apps/web/.env.local-edition]
estimate: 0.5d
round: 0
merged: 834ae3f
blocked_reason:
---

# LE-10 — Serve the web app from the API

Plan: [06-local-edition.md](../06-local-edition.md) §9 (web app). Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

Opening `http://127.0.0.1:47820/` shows the web app, same origin as the API.

## Scope

- `UseStaticFiles` from `wwwroot` + SPA fallback for paths outside `/api`, `/health`, `/storage`, `/local`.
- Cache headers: hashed assets immutable, `index.html` and the service worker `no-cache`; CSP `default-src 'self'` for the SPA.
- A local-edition web build (`VITE_API_URL=/`, auth mode `local` placeholder until LE-11) copied into the API publish output (`IncludeWebApp=true`).

## Definition of done (besides the common one)

- Tests: `/` and a deep link return `index.html`; `/api/v1/unknown` is still a Problem Details 404, not the SPA; assets carry the cache headers; the service worker registers on `127.0.0.1` (Playwright).

## Notes

Can start before LE-01.

## Log (author)

**24.11.2026 (claude).** Commits `6f8f43b` (feature) and `c1e856e` (lint fix in the new spec), branch `feat/serve-web-app`, worktree `C:\dev\jmac-wt\LE-10`.

### What was done
- `src/backend/Jmac.Api/WebApp/WebAppHosting.cs`: `UseWebApp()` serves static files from `WebApp:RootPath` (default `wwwroot` next to the API) and `MapWebAppFallback()` answers GET/HEAD page addresses with `index.html`. Both do nothing when the folder has no `index.html`, so the cloud API and all other test hosts are unchanged. Reserved prefixes (`/api`, `/health`, `/storage`, `/local`, `/openapi`, `/scalar`) and other methods stay 404 Problem Details; addresses with a file extension never fall back (`nonfile`), so a missing hashed asset is a 404, not HTML.
- Headers: the web app's CSP (`default-src 'self'`, inline styles for the templates, `data:`/`blob:` images and frames, **`font-src 'self' data:`**, `connect-src 'self'`, `frame-ancestors 'none'`…); `/assets/*` `public, max-age=31536000, immutable`, everything else `no-cache`. `SecurityHeaders` now keeps a CSP the answer set itself (like it already did for Cache-Control); API answers keep `default-src 'none'`.
- Web build: `pnpm build:local` (= `vite build --mode local-edition --outDir dist-local`, Turbo task `build:local` depending on `^build`); the mode sets `import.meta.env.VITE_AUTH_MODE = 'local'` (typed in `vite-env.d.ts`, read by the local sign-in in LE-11) and leaves `VITE_API_URL` unset, so the app calls its own origin. `dist-local/` ignored by git, Prettier and ESLint.
- Publish: `dotnet publish src/backend/Jmac.Api -p:IncludeWebApp=true` runs `pnpm turbo run build:local --filter=@jmac/web` and publishes `dist-local` into `wwwroot` (excluded from the single-file bundle). Checked with a self-contained single-file publish: `wwwroot` holds index.html, assets, sw.js, manifest.

### Decisions
- Enabled by the presence of a built web app, not by a setting: no configuration needed in the local edition, nothing changes in the cloud.
- No `.env.local-edition` file: `.env.*` is git-ignored for secrets, so the mode's one value is set in `vite.config.ts`.
- Observation (not changed): `apps/web/public/staticwebapp.config.json` has the same missing `font-src` for the cloud deployment (inlined fonts are blocked there too); the file goes away with LE-24.

### Tests
- `tests/Jmac.Api.IntegrationTests/WebAppTests.cs` (13 tests, real API host with a temporary built-web-app folder): pages and deep links → index.html with the web app CSP, no-cache, nosniff; `/api/v1/unknown`, `/api`, `/health/unknown`, `/storage/…`, `/local/…` → 404 Problem Details with the data CSP; `/api/v1/me` still JSON with `no-store` and the data CSP; hashed asset immutable, `sw.js` and the manifest no-cache with the right content types; missing asset → 404; POST to a page → 404; no web app folder → 404 Problem Details.
- `apps/web/e2e/local-edition.spec.ts` (Playwright, real Chrome; skipped unless `E2E_LOCAL_EDITION_URL` is set): against the published API (`dotnet publish -p:IncludeWebApp=true`, started on `http://127.0.0.1:47864`) — the editor renders, the origin is `127.0.0.1`, `navigator.serviceWorker.ready` reports `/sw.js`, a deep link renders, **no CSP violation in the console**. Passed; skipped without the variable.

### Sabotage proofs
1. Reserved prefixes ignored by the fallback (`|| IsReserved(...)` → `|| false`): `Addresses_of_the_api_that_match_nothing_stay_api_errors` failed for `/api/v1/unknown`, `/health/unknown`, `/storage/anything`, `/local/anything`. Restored.
2. `SecurityHeaders` overwriting any CSP (removed `&& string.IsNullOrEmpty(headers.ContentSecurityPolicy)`): `Pages_and_deep_links_answer_with_the_web_app_under_its_own_policy` failed (Expected the web app CSP, Actual `default-src 'none'; frame-ancestors 'none'`). Restored with `git checkout -- <file>`.
3. Everything cached as immutable (`: RevalidateCacheControl` → `: ImmutableCacheControl`): `Hashed_assets_are_immutable_and_everything_else_is_checked_again` and the pages test failed (Expected True for no-cache, Actual False). Restored.
4. Not planned but real: the first Playwright run against the published API failed with 16 CSP violations (`Loading the font 'data:font/woff2;…' violates … "default-src 'self'"`); adding `font-src 'self' data:` fixed it and the same test passed.

Honest note: my first round of sabotages 2 and 3 was invalid — restoring with `git checkout -- src` before the first commit also reverted my own uncommitted changes, so those runs tested the wrong code. I restored the changes, re-ran the tests (16/16), committed, and repeated sabotages 2 and 3 on the committed code with clean builds (results above).

### Local checks
- `dotnet format --verify-no-changes` ✔ · `dotnet build -c Release` ✔ (0 warnings) · `dotnet test -c Release` ✔ 771 total, 768 passed, 0 failed, 3 skipped (live Gemini, live Claude Code, symlinks without developer mode) · `pnpm turbo run build test lint` ✔ 15/15 (after `c1e856e`; before it ESLint refused three non-null assertions in the new spec).

For the reviewer: to repeat the browser check, `dotnet publish src/backend/Jmac.Api -c Release -r win-x64 --self-contained -p:PublishSingleFile=true -p:IncludeWebApp=true -o <dir>`, start `<dir>\Jmac.Api.exe` with `ASPNETCORE_ENVIRONMENT=Development`, `ASPNETCORE_URLS=http://127.0.0.1:<port>`, `Storage__EnsureContainer=false`, `Database__MigrateOnStartup=false` and any SQL Server connection string (the static files need no database), then `E2E_LOCAL_EDITION_URL=http://127.0.0.1:<port> pnpm exec playwright test local-edition` in `apps/web`. Expect a small conflict in `Program.cs` with LE-06/LE-07 when merging.

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (gemini)

Read: task, log, `git diff main...HEAD` (`6f8f43b`, `c1e856e`). Scope and definition of done are met: static files + SPA fallback guarded by reserved prefixes (`/api`, `/health`, `/storage`, `/local`, `/openapi`, `/scalar`), `nonfile` constraint and GET/HEAD-only check; immutable cache headers on `/assets/*` and `no-cache` elsewhere; web-app CSP preserved while API responses keep `default-src 'none'` and `no-store`; local-edition Vite build (`build:local`) and `IncludeWebApp=true` publish target with `ExcludeFromSingleFile="true"`; 13 integration tests + Playwright spec. No important findings.

1. [nit] `src/backend/Jmac.Api/WebApp/WebAppHosting.cs:79` — `FindRoot` resolves `"wwwroot"` against `app.Environment.ContentRootPath` only. If the published single-file `Jmac.Api.exe` is launched from another working directory without `WorkingDirectory` set to the exe folder, `ContentRootPath` can be the caller's CWD instead of `AppContext.BaseDirectory`, so `FindRoot` returns `null` and `/` returns 404 despite `wwwroot/index.html` sitting next to the exe. Falling back to `Path.Combine(AppContext.BaseDirectory, "wwwroot")` when `WebApp:RootPath` is unset prevents this (and `LE-12` should set `WorkingDirectory` explicitly too).
2. [nit] `src/backend/Jmac.Api/WebApp/WebAppHosting.cs:44` — `new PhysicalFileProvider(root)` is `IDisposable`; registering disposal on `app.Lifetime.ApplicationStopping` avoids leaking its watcher across host restarts/test factories.

Checks (in `C:\dev\jmac-wt\LE-10`): `dotnet format --verify-no-changes` ✔ · `dotnet build -c Release` ✔ (0 warnings) · `WebAppTests` ✔ (13/13) · `pnpm turbo run build test lint` ✔ (15/15). Not repeated here: full `dotnet publish -p:IncludeWebApp=true` + live Playwright `local-edition.spec.ts` run (verified by author).
Sabotage repeated: changed `WebAppHosting.IsReserved` to exact match instead of prefix match → `WebAppTests.Addresses_of_the_api_that_match_nothing_stay_api_errors` failed on all 4 sub-paths (`/api/v1/unknown`, `/health/unknown`, `/storage/anything`, `/local/anything`) at `WebAppTests.cs:63` (`Expected: NotFound, Actual: OK`) ✔; restored with `git checkout -- .`, verified clean `git status` and Release build.

Status → done.
