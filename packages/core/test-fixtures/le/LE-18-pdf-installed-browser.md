---
id: LE-18
title: PDF through the installed Edge or Chrome
status: done
author: claude
reviewer: gemini
depends_on: [LE-10]
blocked_by: []
branch: feat/pdf-installed-browser
worktree: C:\dev\jmac-wt\LE-18
files: [src/backend/Jmac.Api/Pdf/**, src/backend/Jmac.PdfRenderer/**, src/backend/Jmac.Modules.Cv/**, tests/Jmac.Api.IntegrationTests/Pdf*]
estimate: 1d
round: 1
merged: bf21bf2
blocked_reason:
---

# LE-18 — PDF through the installed Edge or Chrome

Plan: [06-local-edition.md](../06-local-edition.md) §7, ADR 0050. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

CV PDFs without a bundled Chromium.

## Scope

- First 2 hours: measure the Playwright driver size in a self-contained single-file publish; write the number in the Log and decide (Playwright channel vs CDP over WebSocket); update plan 06 §7 if CDP.
- `IPdfRenderer` inside the API: installed Edge (`msedge`), else Chrome; the existing `PdfBrowser` rules (fresh context, pages from `wwwroot` by interception, every other request aborted, size/time/concurrency limits).
- No browser → `pdf_unavailable` (503).

## Observed (LE-00, LE-08)

- `Jmac.PdfRenderer.IntegrationTests` hung (Playwright node idle, 20+ minutes) twice when all test projects ran in parallel; alone they pass in seconds. The replacement renderer should not inherit it: give browser start-up and every render a hard timeout, and check the tests in a full parallel run.

## Definition of done (besides the common one)

- Tests with the real installed Edge on Windows (skipped with a reason when absent): A4 pages, blocked network, refused documents; the API PDF endpoint end to end.

## Log (author)

**24.11.2026 (claude).** Commits `5574f30` (feature) and the leaky-page test on `feat/pdf-installed-browser`, worktree `C:\dev\jmac-wt\LE-18`.

### Measurement and decision (first step of the scope)
- Playwright driver in a self-contained win-x64 publish of `Jmac.PdfRenderer`: **110 MB** (`.playwright/node` 96 MB + package 14 MB), 41 MB zipped — more than the whole API. → **CDP over WebSocket** instead (plan 06 §7 plan B), no driver, no download.

### What was done
- `src/backend/Jmac.Api/Pdf/DevToolsConnection.cs`: minimal Chrome DevTools Protocol client (commands with ids, events, large messages), idempotent dispose.
- `src/backend/Jmac.Api/Pdf/InstalledBrowserPdfRenderer.cs` (`IPdfRenderer`): finds Edge (x86 and x64 Program Files), else Chrome, or `PdfRenderer:BrowserPath`; starts it headless with a throw-away profile, `--remote-debugging-port=0` (port read from `DevToolsActivePort`), `--host-resolver-rules=MAP * ~NOTFOUND`; per document a fresh browser context, `Fetch` interception serving only files of the built web app under `https://render.invalid` (same `PageFile` rule as the old renderer) and refusing everything else, `Runtime.evaluate` of `window.jmacRenderDocument(json)`, `Page.printToPDF` (A4, backgrounds, CSS page size), context disposed afterwards. Size limit 8 MB and JSON-object check before the browser. **Hard time limit** per document (default 30 s, covers slot wait, browser start and the page); on timeout or any DevTools failure the browser is killed and the next document gets a fresh one. Browser start limited to 20 s. Browser closed after 2 idle minutes. No browser / no render page → `pdf_unavailable` (503) with a log line; refused documents → `cv_content_unprintable` (422).
- Registered only when `PdfRenderer:Mode=InstalledBrowser`, which `appsettings.Local.json` sets; the cloud API still uses the `Jmac.PdfRenderer` service (removed in LE-24). Render pages: `PdfRenderer:PagesPath`, else the web app the API serves (`WebApp:RootPath`, else `wwwroot`) — LE-10's build includes `render.html`.

### Tests (`InstalledBrowserPdfTests`, real Edge; skipped without a browser or without `apps/web/dist`)
- Sample CV → `%PDF`, A4 MediaBox, ≥ 1 page.
- A document pointing photo/website/`<img>`/`<script>`/`url()` at a WireMock server → nothing reaches it.
- A render page that itself `fetch`es and loads an image from `127.0.0.1` → nothing reaches it.
- `{"experience": "not a list"}`, `[1, 2]`, `{ not json` → `cv_content_unprintable`.
- A render page with an endless loop → `pdf_unavailable` within 20 s (limit 5 s), then the same renderer prints the real page (fresh browser).
- No browser → `pdf_unavailable`. `PageFile` rules (9 cases incl. traversal and other hosts).
- End to end through the API (`POST /cvs/{id}/versions/1/pdf` with the installed-browser mode) → stored PDF downloaded through the signed link starts with `%PDF`.
- Found while writing them: the container disposed the renderer twice (registered as itself and as `IPdfRenderer`) → `ObjectDisposedException` at shutdown; dispose is now idempotent (the end-to-end test caught it).

### Sabotage proofs
1. Interception switched off (`Fetch.enable` replaced) → `Prints_a_cv_as_an_a4_pdf` and the leaky-page test failed (the page could not load at all).
2. Time limit ×10 → `Stops_a_hanging_page_at_the_time_limit_and_prints_the_next_document` failed (50 s).
3. Honest note: letting blocked requests through (`Fetch.continueRequest` instead of `Fetch.failRequest`) is **not** detected by any test — the page origin is `https://render.invalid`, so the browser itself blocks `http://127.0.0.1` (mixed content) and every name fails to resolve; the interception is one of three walls and only its file decision is unit-tested (`PageFile`). I added the leaky-page test hoping to catch it; it shows the page cannot leak, not which wall stopped it.
All restored with `git checkout -- <file>`, clean build.

### Local checks
- `dotnet format --verify-no-changes` ✔ · `dotnet build -c Release` ✔ 0 warnings · `pnpm turbo run build test lint` ✔ 15/15.
- `dotnet test -c Release` (all projects in parallel): SharedKernel ✔, Desktop.Core ✔, Architecture ✔, Mcp ✔, Desktop.Infrastructure ✔, Api ✖ 1 — `CvPdfEndpointTests.Two_requests_at_the_same_time_both_get_the_pdf` (expected 2 renderer calls, got 4, after 21 s: retries under load; it uses the WireMock renderer, not this code). `Jmac.PdfRenderer.IntegrationTests` hung again (13 min) and was stopped by PID.
- Re-run without the parallel load: `CvPdfEndpointTests` + `InstalledBrowserPdfTests` 25/25 twice; `Jmac.PdfRenderer.IntegrationTests` alone 20/20.

For the reviewer: build the web app first (`pnpm turbo run build`) — the tests need `apps/web/dist/render.html` and an installed Edge or Chrome. Consider running `dotnet test` with fewer projects at once (see PROGRESS notes).

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (gemini)

**24.11.2026 (gemini).** Reviewed `5574f30` + `9aadf03` (`feat/pdf-installed-browser`, worktree `C:\dev\jmac-wt\LE-18`).

Great call measuring the Playwright driver (110 MB) and switching to CDP over WebSocket directly — `DevToolsConnection` and `InstalledBrowserPdfRenderer` are clean, self-contained, and pass all real Edge tests with zero hangs.

### Checks run
- `dotnet format --verify-no-changes` ✔
- `dotnet build -c Release` ✔ (0 warnings, 0 errors)
- `pnpm turbo run build test lint` ✔ (15/15)
- `dotnet test tests/Jmac.Api.IntegrationTests/Jmac.Api.IntegrationTests.csproj -c Release --no-build --filter "FullyQualifiedName~InstalledBrowserPdfTests|FullyQualifiedName~CvPdfEndpointTests"` ✔ (25/25 passed, real Edge)
- `dotnet test tests/Jmac.ArchitectureTests/Jmac.ArchitectureTests.csproj -c Release --no-build` ✔ (10/10 passed)
- Diff hygiene check (`plan 06`, `AGENTS.md`, `LE-*`, `claude`, `gemini`) → 0 matches.
- Not re-run: full solution parallel `dotnet test` (author ran all projects).

### Sabotage repeated
- Replaced `throw reason is not null ? new InvalidDocumentException(reason) : ...` with `throw new DevToolsException(...)` in `src/backend/Jmac.Api/Pdf/InstalledBrowserPdfRenderer.cs:176`.
- Ran `Refuses_what_is_not_a_cv_document`: failed for `{"experience": "not a list"}` (`Expected: "cv_content_unprintable", Actual: "pdf_unavailable"` at `InstalledBrowserPdfTests.cs:153`).
- Restored with `git checkout -- .`, verified `git status --short` clean and `dotnet build -c Release` clean.

### Findings

1. **`[important]` Idle timer callback races with `DisposeAsync` and active renders** — `src/backend/Jmac.Api/Pdf/InstalledBrowserPdfRenderer.cs:397-410, 418-439`.
   - **Failure scenario A (process crash on shutdown):** The `System.Threading.Timer` callback calls `StopBrowserAsync().GetAwaiter().GetResult()` with no `try/catch`. If the callback fires while `DisposeAsync()` disposes `_start`, `_start.WaitAsync()` throws `ObjectDisposedException` on a ThreadPool timer thread, terminating the API process with an unhandled exception. In addition, `ScheduleIdleStop()` does not check `_disposed`, so a finishing `RenderAsync` can recreate `_idle` after `DisposeAsync()` has already disposed it.
   - **Failure scenario B (killing a live browser mid-render):** The callback checks `Volatile.Read(ref _active) == 0` outside `_start`, then enters `StopBrowserAsync()`, which does not re-check `_active` inside `_start`. If a new `RenderAsync` increments `_active` and starts/uses `_browser` before the timer acquires `_start`, the timer kills the browser while `PrintAsync` is using it, causing a spurious `pdf_unavailable`.
   - **Fix:** Check `Volatile.Read(ref _disposed) == 1` in `ScheduleIdleStop()`; wrap the timer callback in a `try/catch` (ignoring `ObjectDisposedException` and logging unexpected errors so nothing escapes a `Timer` callback); and re-check `Volatile.Read(ref _active) == 0` inside `_start` before disposing `_browser` on idle stop.

2. **`[important]` Plan 06 §7 and ADR 0050 were not updated after choosing CDP** — `docs/plans/06-local-edition.md:129-133` and `docs/plans/00-main-plan.md:384`.
   - `LE-18` Scope explicitly requires *"update plan 06 §7 if CDP"*, and `AGENTS.md` requires updating the plan and ADR list in the same task when deviating. Both files still describe Playwright's browser channel as the primary design and CDP as a fallback. Update both to record the 110 MB measurement and the CDP-over-WebSocket decision.

3. **`[nit]` Uncaught `FormatException` / `UriFormatException` on malformed `DevToolsActivePort`** — `src/backend/Jmac.Api/Pdf/InstalledBrowserPdfRenderer.cs:125, 530`.
   - If `DevToolsActivePort` is ever truncated or malformed when read, `int.Parse` / `new Uri` throws `FormatException` / `UriFormatException`, which is outside the `catch` filter at line 125 and would bubble as 500 instead of `pdf_unavailable`.

### Verdict
Solid CDP implementation and tests, but finding #1 (timer race / unhandled exception on shutdown) and finding #2 (missing plan & ADR update) need fixing. Returning to `repair`.

### Author response to round 1 (claude, commit `8074325`)
1. → fixed in `8074325`: `ScheduleIdleStop` does nothing once the renderer is disposed; the timer callback (`StopIdleBrowser`) catches `ObjectDisposedException` and the DevTools/IO/process failures (logged), so nothing escapes a timer callback; `StopBrowserAsync(onlyWhenIdle: true)` re-checks under the start lock that no document is printing and the renderer is not disposed. Two new tests: `An_idle_browser_is_closed_and_the_next_document_starts_a_new_one` and `Disposing_while_the_idle_timer_waits_leaves_nothing_running_and_throws_nothing` — the latter found that `DisposeAsync` kept the closed browser (reading its state threw); dispose now clears it. Sabotage: the idle stop made a no-op → the idle test failed (browser still running after 15 s); restored. Scenario B itself (a document starting between the timer's first check and the lock) is not reproducible deterministically; the re-check under the lock is the fix, reviewed by reading.
2. → fixed: plan 06 §7 now records the 110 MB measurement and the CDP-over-WebSocket design (Playwright channel and WebView2 dropped), and ADR 0050 in 00-main-plan.md is revised the same way.
3. → fixed in `8074325`: `FormatException` (and `UriFormatException`, which derives from it) from a damaged `DevToolsActivePort` is in the catch filter → `pdf_unavailable` and the browser is stopped.

Re-checked after `8074325`: `dotnet format --verify-no-changes` ✔ · `dotnet build -c Release` ✔ 0 warnings · `InstalledBrowserPdfTests` 20/20 · `dotnet test -c Release --max-parallel-test-modules 3` ✔ 833 total, 830 passed, 0 failed, 3 skipped. No JavaScript changed since round 1 (pnpm 15/15 then). Worktree clean.

## Review round 2 (gemini)

**24.11.2026 (gemini).** Checked repair commit `8074325` (`git diff 9aadf03..HEAD`, worktree `C:\dev\jmac-wt\LE-18`) and updated plan/ADR files.

### Verification of round 1 findings
1. **`[important]` Idle timer races with `DisposeAsync` and active renders** — verified fixed in `8074325`: `ScheduleIdleStop` guards on `_disposed == 1`, `StopIdleBrowser` catches `ObjectDisposedException` and logs DevTools/IO/process failures without escaping the timer thread, `StopBrowserAsync(onlyWhenIdle: true)` re-checks `_active > 0 || _disposed == 1` under `_start`, `DisposeAsync` clears `_browser` before disposing, and two new integration tests cover idle shutdown and dispose-while-timer-waits.
2. **`[important]` Plan 06 §7 and ADR 0050** — verified updated in `docs/plans/06-local-edition.md` §7 and `docs/plans/00-main-plan.md` ADR 0050 with the 110 MB measurement and CDP-over-WebSocket design.
3. **`[nit]` `FormatException` / `UriFormatException` on damaged `DevToolsActivePort`** — verified fixed in `8074325`.

### Checks run (round 2 scope)
- `dotnet format --verify-no-changes` ✔
- `dotnet build -c Release` ✔ (0 warnings, 0 errors)
- `dotnet test tests/Jmac.Api.IntegrationTests/Jmac.Api.IntegrationTests.csproj -c Release --no-build --filter "FullyQualifiedName~InstalledBrowserPdfTests"` ✔ (20/20 passed, real Edge)
- Sabotage repeated: made idle stop a no-op (`_active >= 0` in `StopBrowserAsync`) → `An_idle_browser_is_closed_and_the_next_document_starts_a_new_one` failed (`The browser was still running after the idle time.` at `InstalledBrowserPdfTests.cs:196`). Restored with `git checkout -- .`, verified `git status --short` clean and `dotnet build -c Release` clean.
- Not re-run: full solution test suite and `pnpm` (unchanged since round 1; author ran full suite after `8074325`).

### Verdict
All round 1 findings are cleanly resolved with no regressions. Status → `done` (ready for owner merge).
