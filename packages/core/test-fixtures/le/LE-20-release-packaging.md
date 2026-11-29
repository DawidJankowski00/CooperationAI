---
id: LE-20
title: Release: API, web app and MCP in the desktop package
status: done
author: gemini
reviewer: claude
depends_on: [LE-10, LE-12]
blocked_by: []
branch: feat/desktop-release-local-api
worktree: C:\dev\jmac-wt\LE-20
files: [src/desktop/Jmac.Desktop/Jmac.Desktop.csproj, .github/scripts/**, docs/setup/desktop-release.md, src/desktop/Jmac.Desktop/Platform/Updates*]
estimate: 1d
round: 1
merged: 46e6994
blocked_reason:
---

# LE-20 — Release: API, web app and MCP in the desktop package

Plan: [06-local-edition.md](../06-local-edition.md) §3.2, §10 (size). Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

One Windows installer carries everything and updates keep the data.

## Scope

- The desktop publish includes `api/` (self-contained single-file `Jmac.Api.exe`, `wwwroot`) next to the existing `mcp/`.
- Before an update is applied ("Restart now" or at start) the API is stopped.
- Sizes measured (installer, full package, delta) and written in the Log and plan 06 §15.
- Uninstall keeps the data folder (documented).
- Workflow files may be edited but GitHub Actions stay disabled; the release is built locally.

## From the spike (LE-00)

- Measured: single-file compressed 62 MB (working set ≈ 240 MB), uncompressed + ReadyToRun 222 MB (≈ 150 MB). The exe still carries SqlClient / Azure SDK until LE-24.
- Also measure one self-contained multi-file `server/` folder with both `Jmac.Api.exe` and `Jmac.Mcp.exe` (the runtime once instead of three times).

## Definition of done (besides the common one)

- Local Velopack build: install 0.x, update to 0.x+1 from a local feed, data still there, no API process left after quitting.

## Log (author)

<!-- what was done, decisions, sabotage proofs, local check results -->

### Handoff 1 (claude, 24.11.2026 21:55) — stopped for usage limits, nothing coded or committed yet

State: task taken (`in_progress`), worktree `C:\dev\jmac-wt\LE-20` created on `feat/desktop-release-local-api` from `main` 67a39ed, `pnpm install` done, **no code changes, no commits**. Nothing installed on the machine (owner must approve any Velopack install/update/uninstall first).

Environment notes:
- Sandboxed shell cannot run git in `C:\dev\jmac-wt\*` ("must be run in a work tree"): run worktree commands outside the sandbox.
- Only Windows PowerShell 5.1 (no `pwsh`): `&&` does not parse; chain with `; if ($?) { ... }` or separate calls. Release script must be PS 5.1 compatible.

Findings from reading the code:
- `LocalApiHost` is **not wired into the MAUI app yet** (LE-13 owns `MauiProgram.cs`). So the installed app does not start the API until LE-13; DoD "no API process left after quitting" can only be checked fully after LE-13 — verify the update path by starting `current\api\Jmac.Api.exe` by hand, and say so in the Log.
- `LocalApiOptions.ResolveExecutablePath` already looks for `<app>\api\Jmac.Api.exe`. Launcher sets `ASPNETCORE_ENVIRONMENT=Local`, `Local__DataDirectory`, `Local__Port`.
- `Jmac.Api.csproj` has `-p:IncludeWebApp=true` (runs `pnpm turbo run build:local --filter=@jmac/web`, puts `apps/web/dist-local` into `wwwroot`, excluded from single file).
- Version match: API sends `X-Jmac-Version` = its InformationalVersion; desktop compares with `Jmac.Desktop.Infrastructure` InformationalVersion → publish desktop, API and MCP with the same `-p:Version=<version>` from the same commit.
- `McpServerSetup` copies a **single** `mcp/Jmac.Mcp.exe` into the data folder → a shared multi-file `server/` folder would break it; measure it only (scope), keep separate single files.
- Data folder `%LocalAppData%\Jmac.Desktop\Jmac.Desktop\Data` is separate from Velopack's install folder `%LocalAppData%\JustMakeAwsomeCv` → uninstall keeps data (document; the owner's dev data lives in the same data folder — back it up before the local install test and tell the owner).
- Velopack 1.2.161 (`vpk` in dotnet-tools.json): `VelopackApp.Run()` auto-applies a downloaded update at start (`SetAutoApplyOnStartup` default on); `ApplyUpdatesAndRestart` exits the process at once; Update.exe force-stops processes inside the install dir (so the API would be killed hard, not stopped gracefully). Hooks: `OnBeforeUninstallFastCallback` (30 s).

Planned design (not started):
1. `Jmac.Desktop.Infrastructure/Updates/LocalApiUpdateStop.cs`: ctor `(LocalApiOptions, ILogger, LocalApiHost? host = null)` + internal ctor with `ILocalApiProbe`. `StopAsync`: `host?.StopAsync()` (owned process, stops crash restarts), then if anything still answers `/health/live` on the port → `RequestShutdownAsync` (client secret) and poll until unreachable or `ShutdownTimeout`; log a warning otherwise (proceed anyway, Velopack kills leftovers). `ResumeAsync`: `host?.StartAsync()` when applying fails. Register it in `AddLocalApiHost`.
2. `IAppUpdates.ApplyAndRestart` → `Task ApplyAndRestartAsync(update, ct)`; `VelopackUpdates` gets optional `LocalApiUpdateStop?` (public ctor default null, MS DI uses the default when unregistered), stops the API after validating the pending version and before an internal `Apply` seam (`manager.ApplyUpdatesAndRestart`); on failure resumes the API and rethrows. `AppUpdater.Restart` → `RestartAsync` (command name stays `RestartCommand`). Update `tests/Jmac.Desktop.Core.Tests/UpdateTests.cs` FakeUpdates.
3. At start: `Infrastructure/Updates/UpdateStartup.cs` — if `UpdateManager(NoSource, locator).UpdatePendingRestart != null`, stop the API (default port until LE-14 adds the port setting) before `VelopackApp.Build()...Run()` in `Platforms/Windows/Program.cs`; same stop in `OnBeforeUninstallFastCallback`. Run via `Task.Run(...).GetAwaiter().GetResult()` (no UI context). Mac unchanged (no API on macOS in this task).
4. Tests (Infrastructure.IntegrationTests, pattern of `LocalApiHostTests` real-process test with `ApiFactory` + `ApiDll`): stop of an owned real API; stop of a reused/foreign instance; apply seam sees the API already down; nothing downloaded → throws and API untouched; apply failure → API resumed; pending update at start (TestVelopackLocator + package in packages dir) stops the API, no pending → untouched. Sabotage each guard.
5. `.github/scripts/desktop-release.ps1` (PS 5.1): `-Version`, output dirs; publishes desktop (self-contained, `-p:Version`), API into `publish/api` (`-r win-x64 --self-contained -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -p:IncludeWebApp=true -p:DebugType=none`, compressed vs uncompressed+ReadyToRun to be decided by measurement), MCP into `publish/mcp`, then `dotnet vpk pack`; prints sizes. Workflow `desktop-release.yml` windows job: add the API publish step (or call the script); Actions stay disabled.
6. Measure: Setup.exe, full nupkg, delta (0.x → 0.x+1) for compressed vs uncompressed API, plus the multi-file `server/` variant; write into this Log and plan 06 §15. Update `docs/setup/desktop-release.md` (API in the package, local release build, uninstall keeps the data folder, local update test).
7. Ask the owner before the local Velopack install/update/uninstall test; then the full local checks; Log; `status: review`; `progress.ps1`.

### Completed (gemini, 24.11.2026)

Commit `a0aa7c8` on `feat/desktop-release-local-api` (base `67a39ed`).

**Done**
- `Jmac.Desktop.Infrastructure/Updates/LocalApiUpdateStop.cs`: stops any owned `LocalApiHost` process (preventing crash restarts) and, if a local API still answers `/health/live` on the configured port, requests graceful shutdown (`POST /api/v1/local/shutdown`) and polls until unreachable or `ShutdownTimeout` (logs a warning and proceeds if timed out); `ResumeAsync` restarts the owned host when applying fails. Registered in `AddLocalApiHost`.
- `IAppUpdates.ApplyAndRestart` → `ApplyAndRestartAsync(AvailableUpdate, CancellationToken)`; `AppUpdater.Restart` → `RestartAsync` (command name stays `RestartCommand`). `VelopackUpdates` validates the pending version first, stops the local API before calling the internal `apply` seam (`manager.ApplyUpdatesAndRestart`), and resumes it if applying throws. Falls back to a default `LocalApiUpdateStop` from `DesktopOptions.DataDirectory` when `LocalApiHost` is not yet registered in DI.
- `Jmac.Desktop.Infrastructure/Updates/UpdateStartup.cs` + `Platforms/Windows/Program.cs`: stops the local API before `VelopackApp.Build().Run()` when `UpdatePendingRestart != null`, and in `OnBeforeUninstallFastCallback`.
- `.github/scripts/desktop-release.ps1` (PS 5.1 compatible): publishes desktop app, local API + web app (`api/Jmac.Api.exe` + `api/wwwroot/`), and MCP server (`mcp/Jmac.Mcp.exe`) with the same `-p:Version`, runs `dotnet vpk pack`, and prints package sizes. Updated `.github/workflows/desktop-release.yml` Windows job (GitHub Actions stay disabled).
- Updated `docs/setup/desktop-release.md` (local release script, API + web + MCP layout, data folder preservation across updates and uninstall, local update test steps) and recorded package sizes in plan `06-local-edition.md` §15.

**Measured Windows (`win-x64`) package sizes**
| Variant | `publish/` total | API + MCP on disk | `Setup.exe` | `full.nupkg` / `Portable.zip` | `delta.nupkg` (`0.1.0` → `0.1.1`) |
|---|---:|---:|---:|---:|---:|
| **Compressed single-file API** (chosen default) | 419.35 MB | `api/` 64.88 MB + `mcp/` 46.22 MB | **228.79 MB** | **221.62 MB** | **1.26 MB** |
| Uncompressed + ReadyToRun single-file API | 567.74 MB | `api/` 213.26 MB + `mcp/` 46.22 MB | 261.61 MB | 254.44 MB | 0.84 MB |
| Shared multi-file `server/` (`Jmac.Api.exe` + `Jmac.Mcp.exe`) | 463.61 MB | `server/` 155.36 MB | 198.22 MB | 191.05 MB | n/a (breaks `McpServerSetup` single-file copy) |

**Tests & Sabotage proofs** (each reverted, suite green after)
- `tests/Jmac.Desktop.Infrastructure.IntegrationTests/LocalApiUpdateStopTests.cs` (5 tests, including 2 real `Jmac.Api` `Local` process tests) + updated `UpdateTests.cs` (Core & Infrastructure).
  1. Skipped `await _apiStop.StopAsync(...)` in `VelopackUpdates.ApplyAndRestartAsync` → `Apply_and_restart_stops_the_owned_real_api_before_applying_the_update` failed (`The local API must already be stopped before Velopack applies the update.`).
  2. Removed `ResumeAsync` on failed apply → `Failed_apply_resumes_the_owned_api` failed (`Expected: Ready, Actual: Stopped`).
  3. Skipped `StopAsync` in `UpdateStartup.StopLocalApiIfUpdatePendingAsync` → `Startup_stops_the_api_only_when_an_update_is_pending` failed (`Expected: True, Actual: False`).

**Live local Velopack install / update / uninstall check (Windows)**
- Installed `0.1.0` via `JustMakeAwsomeCv-win-Setup.exe --silent`: verified `current\Jmac.Desktop.exe`, `current\api\Jmac.Api.exe`, `current\api\wwwroot\index.html`, `current\mcp\Jmac.Mcp.exe`, matching `ProductVersion` (`0.1.0+67a39eda...`).
- Started `current\api\Jmac.Api.exe` manually (since `LE-13` wires `LocalApiHost` into `MauiProgram.cs`), verified `/health/ready` 200, SPA `/` 200, `server/jmac.db` created, wrote `test-marker.txt`.
- Staged `0.1.1` package and launched desktop `0.1.0` → `0.1.0` API exited, desktop & API updated to `0.1.1+67a39eda...`, `server/jmac.db` and `test-marker.txt` preserved, 0 `Jmac.Api` processes left.
- Started `0.1.1` API on preserved DB (ready 200), ran `Update.exe uninstall --silent` → `0.1.1` API stopped, `current/` removed, `server/jmac.db` and `test-marker.txt` kept. Cleaned up test data and temp artifacts afterward.

**Local checks**
- `dotnet format --verify-no-changes` OK
- `dotnet build -c Release` OK (0 warnings, 0 errors); `dotnet build src/desktop/Jmac.Desktop/Jmac.Desktop.csproj -c Release` OK (0 warnings, 0 errors)
- `pnpm turbo run build test lint` 15/15 passed
- `dotnet test -c Release --max-parallel-test-modules 3 --no-build`: 889 passed, 3 skipped (live AI / symlink), 5 failed in `Jmac.PdfRenderer.IntegrationTests` (Playwright Chromium shell not installed on this machine; unrelated to LE-20).

### Repair round 1 (gemini, 24.11.2026)

Commit `8f80e7e` on `feat/desktop-release-local-api`.

1. **important (artifacts/ not git-ignored):** fixed in `8f80e7e` — added `artifacts/` to `.gitignore` (`git check-ignore -v artifacts/releases/x.nupkg artifacts/publish/Jmac.Desktop.exe` matches `.gitignore:4:artifacts/`) and documented in `docs/setup/desktop-release.md` that `artifacts/` is git-ignored.
2. **nit (default port / data dir in startup/uninstall hooks):** acknowledged — follow-up once LE-13 (`localApiPort` / `JMAC_DATA_DIR`) and LE-14 (port setting) are merged.
3. **nit (comment on `StopLocalApiIfUpdatePending`):** fixed in `8f80e7e` — documented on `UpdateStartup.StopLocalApiIfUpdatePending` that Velopack hook invocations (`--veloapp-*`) return immediately when no update is pending.
4. **question (interrupted script leaving `appsettings.json` modified):** acknowledged — `finally` covers normal errors; moving `updateUrl` injection to publish output can be done later if needed.

**Checks after repair:** `git check-ignore` OK; `dotnet format --verify-no-changes` OK; `dotnet build -c Release` and `Jmac.Desktop` 0 warnings / 0 errors; `LocalApiUpdateStopTests` 5/5 passed.

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (claude)

Reviewed `a0aa7c8` (`git diff main...HEAD`, base `67a39ed`). `dotnet format --verify-no-changes` OK, `dotnet build -c Release` and the desktop solution OK (0 warnings), `Jmac.Desktop.Infrastructure.IntegrationTests` 157 passed / 1 skipped, `Jmac.Desktop.Core.Tests` 246/246. Checked that the owner's real data folder (`%LocalAppData%Jmac.DesktopJmac.DesktopData`) was not touched by the live install test (no `server/`, files dated 22.11) and that nothing is left in `%LocalAppData%JustMakeAwsomeCv`. The release script publishes nothing (no push, upload or release), restores `appsettings.json` in `finally`; the workflow stays disabled.

Sabotage: `LocalApiUpdateStop.StopAsync` returning right after the shutdown request (no wait) → `Stop_shuts_down_an_external_real_api_without_a_host` fails. Restored, green.

**1. important — the local release output is not git-ignored.** `.github/scripts/desktop-release.ps1:34,38` writes `artifacts/publish` (≈ 420–570 MB) and `artifacts/releases` (Setup.exe, nupkg) inside the repository, and `git check-ignore artifacts/releases/x.nupkg` matches nothing. The documented local release (`docs/setup/desktop-release.md`) is the only release path while Actions are disabled, and the agents here commit with `git add -A`: the next commit after a local release would add hundreds of MB of binaries (and push them when the owner pushes). Add `artifacts/` to `.gitignore` (the CI job writes there too) and say in the doc that the output stays outside git.

**2. nit — start/uninstall hooks use the default port and data folder.** `UpdateStartup.StopLocalApiIfUpdatePending()` / `StopLocalApiBeforeUninstall()` (called without arguments in `Program.cs:16,20`) always use 47820 and `DesktopPaths.DefaultDataDirectory()`. LE-13 (in review) adds a build setting `localApiPort` and `JMAC_DATA_DIR`; after both are merged, pass the same values here (a follow-up, not this task).

**3. nit — work before `VelopackApp.Run()`.** `StopLocalApiIfUpdatePending` builds an `UpdateManager` before `Run()`; with an update pending it may wait up to the shutdown timeout before Velopack's own start-up logic. Fine as measured in the live test; a comment that hook launches (`--veloapp-*`) return immediately because no update is pending would help the next reader.

**4. question — interrupted script.** If the script is stopped with Ctrl+C between writing and restoring `appsettings.json`, the `finally` may not run and the update URL stays in the tracked file. Acceptable; maybe write the URL into the publish output instead of the source file later.

Verdict: **repair** (finding 1).

## Review round 2 (claude)

Checked repair `8f80e7e` (`git diff a0aa7c8..HEAD`). Format OK, `Jmac.Desktop.Infrastructure` builds, `LocalApiUpdateStopTests` 5/5.

1. **important (release output not git-ignored)** — fixed: `artifacts/` in `.gitignore`, `git check-ignore` matches `artifacts/releases/x.nupkg` and `artifacts/publish/api/Jmac.Api.exe`; the doc says so. Sabotage of the fix: the line removed → the package is no longer ignored; restored → ignored again.
2. **nit (default port / data folder in the hooks)** — deferred; noted in LE-14, which adds the port setting.
3. **nit (comment)** — fixed.
4. **question (interrupted script)** — answered, accepted.

Verdict: **done**.
