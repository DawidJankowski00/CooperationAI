---
id: LE-12
title: Desktop: LocalApiHost starts, watches and stops the API
status: done
author: gemini
reviewer: claude
depends_on: [LE-08]
blocked_by: []
branch: feat/desktop-local-api-host
worktree: C:\dev\jmac-wt\LE-12
files: [src/desktop/Jmac.Desktop.Infrastructure/LocalApi/**, tests/Jmac.Desktop.Infrastructure.IntegrationTests/LocalApi*]
estimate: 1.5d
round: 1
merged: b924283
blocked_reason:
---

# LE-12 — Desktop: LocalApiHost starts, watches and stops the API

Plan: [06-local-edition.md](../06-local-edition.md) §3.2, ADR 0045. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

The desktop app owns the API process: start, health wait, restart after a crash, graceful stop, one instance.

## Scope

- In `Jmac.Desktop.Infrastructure` (no MAUI): find `api/Jmac.Api.exe` next to the app (override for development), start it with the `Local` environment, data folder and port.
- Wait for `/health/ready` (20 s); restart after a crash 3 times with backoff, then report; stop with `/local/shutdown`, kill the process tree after 5 s.
- Single instance: a running API with the same version is reused, an older one is asked to shut down first.
- Events/state for the UI (starting, ready, failed + log path).

## From the spike (LE-00)

- Never wait synchronously on the UI thread: the spike froze the app doing that in `CreateMauiApp`. Start the API asynchronously; the window can show a "starting" state after ≈ 4 s while the API needs ≈ 2–5 s.
- A killed app left the API running and holding the port: put the child into a Windows Job Object with `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`, plus the reuse/shutdown logic for what remains (an API from an older version, a manual start).

## Definition of done (besides the common one)

- Tests with a process abstraction (crash loop, timeout, reuse) and one integration test that starts the real published API and stops it, leaving no process behind.

## Log (author)

**24.11.2026 (gemini).** Commit `8f16146` on `feat/desktop-local-api-host`, worktree `C:\dev\jmac-wt\LE-12`.

### What was done
- Implemented `LocalApiHost` in `src/desktop/Jmac.Desktop.Infrastructure/LocalApi/` (plain `net10.0`, no MAUI dependency):
  - `LocalApiModels.cs`: `LocalApiOptions` (auto-discovers `api/Jmac.Api.exe` / `api/Jmac.Api` / `api/Jmac.Api.dll` next to the app, or accepts `ExecutablePath` override; default port `47820`, 20 s startup timeout, 5 s shutdown timeout, 3 crash restarts with `[1s, 3s, 8s]` backoff, 30 s healthy reset window), UI state (`LocalApiState`, `LocalApiFailureKind`, `LocalApiStatus` with `LogPath` and `ReusedExisting`), and test-friendly abstractions (`ILocalApiProcess`, `ILocalApiProcessLauncher`, `ILocalApiProbe`).
  - `WindowsJobObject.cs`: Win32 Job Object (`[LibraryImport]`) configured with `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE` so a killed desktop process automatically terminates the child API and frees the port.
  - `SystemLocalApiProcessLauncher.cs`: starts `Jmac.Api.exe` (or `dotnet Jmac.Api.dll` in dev/tests) with `ASPNETCORE_ENVIRONMENT=Local`, `Local__DataDirectory`, and `Local__Port`, streams stdout/stderr to `<DataDirectory>/server/logs/api.log`, and assigns the child process to `WindowsJobObject`.
  - `HttpLocalApiProbe.cs`: probes `/health/live` (reads `X-Jmac-Version`), `/health/ready`, and requests graceful shutdown (`server/local-client.key` → `POST /api/v1/local/token` → `POST /api/v1/local/shutdown`).
  - `LocalApiHost.cs`: fully asynchronous `StartAsync` (never blocks the UI thread), single-instance check (reuses same version; asks older version to shut down and fails with `OlderInstanceRefusedShutdown` if it stays up), `/health/ready` wait (fails fast on `PortInUseExitCode = 3`, kills stuck child on `StartupTimeout`), background crash watcher (restarts up to 3 times with backoff, then reports `Failed` / `CrashLoop` + `LogPath`), graceful `StopAsync` + `KillTree` fallback after `ShutdownTimeout`, idempotent `DisposeAsync`, `StatusChanged` event, and `AddLocalApiHost` DI helper.
- Enabled `<AllowUnsafeBlocks>true</AllowUnsafeBlocks>` in `Jmac.Desktop.Infrastructure.csproj` for source-generated `[LibraryImport]` P/Invoke in `WindowsJobObject.cs`, and added `ApiDll` assembly metadata to `Jmac.Desktop.Infrastructure.IntegrationTests.csproj`.

### Tests (`tests/Jmac.Desktop.Infrastructure.IntegrationTests/LocalApiHostTests.cs`, 8 tests)
- Process-abstraction tests (7):
  1. `Reuses_running_instance_when_version_matches` (no new process launched, `ReusedExisting == true`).
  2. `Shuts_down_older_instance_before_starting_new_one` (calls shutdown, waits for exit, launches new process).
  3. `Fails_when_older_instance_refuses_to_shut_down` (`OlderInstanceRefusedShutdown`, no launch).
  4. `Times_out_and_kills_process_when_health_ready_never_succeeds` (`StartupTimeout`, `KillTree` called).
  5. `Reports_port_in_use_immediately_when_api_exits_with_port_in_use_code` (`PortInUse`, 1 attempt).
  6. `Restarts_three_times_after_crashes_then_reports_crash_loop` (1 initial + 3 restarts → `CrashLoop` + `LogPath`).
  7. `Graceful_stop_uses_shutdown_endpoint_and_kills_only_on_timeout` (graceful exit without kill, and `KillTree` fallback on timeout).
- Real-process integration test (1):
  8. `Starts_real_local_api_reuses_same_version_and_stops_cleanly_leaving_no_process_behind`: starts real `Jmac.Api.dll` on a free port, verifies `Ready` and log file written, starts a second `LocalApiHost` with the same `X-Jmac-Version` and verifies reuse (`ReusedExisting == true`, 0 launches), then calls `StopAsync` and verifies `/health/live` is unreachable and the child OS PID has exited.

### Sabotage proofs
1. **Single-instance version check** (`LocalApiHost.cs:425` — made `IsSameVersion` return `true` for any non-null version): `LocalApiHostTests.Shuts_down_older_instance_before_starting_new_one` failed at `LocalApiHostTests.cs:92` (`Expected: Ready, Actual: Failed`). Restored → passed.
2. **Crash-loop limit** (`LocalApiHost.cs:371` — changed `_consecutiveCrashes > _options.MaxCrashRestarts` to `+ 1`): `LocalApiHostTests.Restarts_three_times_after_crashes_then_reports_crash_loop` failed at `LocalApiHostTests.cs:179` (`TimeoutException`). Restored → passed.

### Local checks
- `dotnet format --verify-no-changes` ✔ · `dotnet format src/desktop/Jmac.Desktop.slnx --verify-no-changes` ✔
- `dotnet build -c Release` ✔ (0 warnings, 0 errors) · `dotnet build src/desktop/Jmac.Desktop.slnx -c Release` ✔ (0 warnings, 0 errors)
- `pnpm turbo run build test lint` ✔ 15/15
- `dotnet test -c Release --no-build`:
  - `Jmac.Desktop.Infrastructure.IntegrationTests` ✔ (151 passed, 0 failed, 1 skipped live Claude Code; 8/8 `LocalApiHostTests`)
  - `Jmac.Desktop.Core.Tests` ✔ (246/246)
  - `Jmac.ArchitectureTests` ✔ (10/10)
  - `Jmac.SharedKernel.Tests` ✔ (63/63)
  - Not run: `Jmac.Api.IntegrationTests`, `Jmac.Mcp.IntegrationTests`, `Jmac.PdfRenderer.IntegrationTests` (no backend, MCP, or PDF code was changed).

### Repair round 1 (commit `04d851c`)
- **Finding 1 `[important]` (Job Object guard untested + `TryAssignProcess` return value ignored):** fixed in `04d851c`.
  - `SystemLocalApiProcessLauncher.Start` now logs a `[WARN]` line to `api.log` if creating or assigning the Windows Job Object fails.
  - Added Windows integration test `LocalApiHostTests.Closing_job_object_terminates_real_local_api_and_frees_port`: starts the real `Jmac.Api.dll` through `SystemLocalApiProcessLauncher`, waits for `/health/ready`, disposes only the wrapper (closing the Job Object handle without calling `KillTree` or `/local/shutdown`), and asserts the child PID exits and the TCP port can be rebound within 5 s (with orphan cleanup in `finally`).
  - **Sabotage proof:** skipped `job.TryAssignProcess(process.Handle)` in `SystemLocalApiProcessLauncher.cs:71` → `Closing_job_object_terminates_real_local_api_and_frees_port` failed at `LocalApiHostTests.cs:320` (`Child API process (PID 42544) stayed alive after the Windows Job Object closed.`). Restored → passed.
- **Finding 2 `[nit]` (`ReusedExisting` semantics):** fixed in `04d851c` (documented in `LocalApiStatus` XML doc that reused instances are externally owned, neither watched for crashes nor stopped by `StopAsync`).
- **Finding 3 `[nit]` (`IsSameVersion` with null/empty running version):** fixed in `04d851c` (`IsSameVersion` now requires a non-empty `X-Jmac-Version` header before reusing an instance).
- **Finding 4 `[nit]` (unbounded `api.log` growth):** fixed in `04d851c` (`RotateLogIfOversized` rotates `api.log` → `api.previous.log` on start when ≥ 5 MB).
- **Local checks after `04d851c`:**
  - `dotnet format --verify-no-changes` ✔ · `dotnet format src/desktop/Jmac.Desktop.slnx --verify-no-changes` ✔
  - `dotnet build -c Release` ✔ (0 warnings, 0 errors) · `dotnet build src/desktop/Jmac.Desktop.slnx -c Release` ✔ (0 warnings, 0 errors)
  - `LocalApiHostTests` ✔ (9/9 passed). (Other suites and `pnpm` unchanged since commit `8f16146`.)

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (claude)

Reviewed `8f16146` (`git diff main...HEAD`). Checks run in the worktree: `dotnet format --verify-no-changes` OK, `dotnet build -c Release` OK (0 warnings), `Jmac.Desktop.Infrastructure.IntegrationTests` 151 passed / 1 skipped (live Claude Code), 8/8 `LocalApiHostTests`.

Sabotage repeated: `IsSameVersion` accepting any non-null version → `Shuts_down_older_instance_before_starting_new_one` and `Fails_when_older_instance_refuses_to_shut_down` fail. Restored, green.

**1. important — the Job Object guard has no test.** `SystemLocalApiProcessLauncher.cs:67` (`job?.TryAssignProcess(process.Handle)`). Sabotage: that line commented out → all 8 `LocalApiHostTests` still pass. The task's spike note makes this the fix for "a killed app left the API running and holding the port"; if the assignment breaks (wrong handle, `TryCreate` returning null, the P/Invoke signature), the port stays taken after a crash of the desktop app and nothing reports it. Add an integration test on Windows: start the real API through `SystemLocalApiProcessLauncher`, wait for ready, then close only the job (dispose the process wrapper without `KillTree`, or expose the job for the test) and assert the API process exits and the port frees within a few seconds. It must fail with the line above removed (sabotage in the Log). The return value of `TryAssignProcess` is also ignored — at least log a failure to `api.log`.

**2. nit — a reused instance is not watched and not stopped.** `LocalApiHost.cs:91–99`: with `ReusedExisting`, `_process` is null, so a crash of that API is never noticed (no restart, status stays `Ready`) and `StopAsync` leaves it running. Fine if a second desktop instance is prevented elsewhere (LE-13); otherwise say so in the XML doc of `ReusedExisting`.

**3. nit — `ExpectedVersion` null/empty reuses anything on the port.** `LocalApiHost.cs:425` (`IsSameVersion`): a foreign program answering 200 on `/health/live` without `X-Jmac-Version` would be "reused". The default is the assembly version, so only tests/dev hit it; consider requiring a non-null running version.

**4. nit — `api.log` grows without limit** (`FileMode.Append`, `SystemLocalApiProcessLauncher.cs:50`). A size cap or one rotation on start would do.

Verdict: **repair** (finding 1).

## Review round 2 (claude)

Checked repair `04d851c` (`git diff 8f16146..HEAD`). `dotnet format --verify-no-changes` OK, build of the desktop integration tests OK (0 warnings), `LocalApiHostTests` 9/9.

1. **important (Job Object test)** — fixed. Sabotage of the fix: the assignment replaced by a no-op (`process.Handle == nint.Zero`) → `Closing_job_object_terminates_real_local_api_and_frees_port` fails ("stayed alive after the Windows Job Object closed"); the orphan was cleaned by the test (PID gone). Restored, green. The failed assignment is now logged to `api.log`.
2. **nit (reused instance)** — documented on `LocalApiStatus`. Accepted.
3. **nit (empty version)** — fixed: a running API without `X-Jmac-Version` is never reused.
4. **nit (log growth)** — fixed: rotation to `api.previous.log` at 5 MB. Remaining nit: `RotateLogIfOversized` catches only `IOException`, an `UnauthorizedAccessException` from `File.Move` would fail the start (`LaunchFailed`, reported, not a crash).

Verdict: **done**.
