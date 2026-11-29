---
id: LE-08
title: Loopback binding, Host and Origin rules, rate limits
status: done
author: claude
reviewer: gemini
depends_on: [LE-07]
blocked_by: []
branch: feat/local-network-surface
worktree: C:\dev\jmac-wt\LE-08
files: [src/backend/Jmac.Api/Program.cs, src/backend/Jmac.Api/Local/**, tests/Jmac.Api.IntegrationTests/Local*]
estimate: 1d
round: 1
merged: 30981f8
blocked_reason:
---

# LE-08 — Loopback binding, Host and Origin rules, rate limits

Plan: [06-local-edition.md](../06-local-edition.md) §3.3, ADR 0048, AGENTS.md rule 10. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

The local API is reachable only from this computer, only through its own host name, and every endpoint except a short list needs a token.

## Scope

- Kestrel binds `127.0.0.1:<Local:Port>` (default 47820) only; a taken port → exit code and a clear log line.
- Host allowlist middleware (`127.0.0.1:<port>`, `localhost:<port>`) → 400 otherwise.
- Origin filter: an `Origin` that is neither the API itself nor a registered extension origin (an interface LE-09 fills) → 403 before routing; no CORS policy except for those origins.
- Rate limiter on `/local/token` and `/local/pair` (5 / 5 min per remote address + per endpoint).
- `POST /api/v1/local/shutdown` (owner token) for the desktop host; the version in the `/health/live` answer.
- A test that lists every mapped endpoint and fails when one allows anonymous access outside the allowlist (health, SPA files, `/local/token`, `/local/pair`, `/local/tickets/exchange`).

## Definition of done (besides the common one)

- One integration test per rule (Host, Origin, anonymous endpoints, rate limit, binding), each sabotage-checked.

## Log (author)

**24.11.2026 (claude).** Commit `0623af2` on `feat/local-network-surface`, worktree `C:\dev\jmac-wt\LE-08`.

### What was done (all only in the `Local` environment; the cloud API is unchanged)
- `src/backend/Jmac.Api/Local/LocalNetwork.cs`:
  - Kestrel `Listen(IPAddress.Loopback, Local:Port)` (default 47820, validated 1–65535) — overrides `ASPNETCORE_URLS`.
  - `RunLocalAsync`: a taken port (`IOException` with `AddressInUseException`) logs one critical line ("Port N on 127.0.0.1 is already used by another program. Close that program or choose another port (Local:Port).") and ends with exit code **3** (`PortInUseExitCode`).
  - Host allowlist through the framework's host filtering: `127.0.0.1` and `localhost` only, empty Host refused → 400.
  - Origin filter before routing: an `Origin` that is neither the API's own (`scheme://host`) nor in `ILocalOriginRegistry` → 403 `origin_not_allowed`. CORS default policy only for registered origins (`PostConfigure`, so the cloud `Cors:AllowedOrigins` can never apply). The registry is in memory and empty — LE-09 fills it from pairing.
  - Rate limit `local-attempts`: 5 requests / 5 minutes per endpoint and caller address, own 429 Problem Details `too_many_attempts` with `Retry-After`; applied to `POST /local/token` (LE-09 adds it to pairing).
  - `POST /api/v1/local/shutdown` (policy `local-owner`: authenticated with `sub = local|owner`) → 202, stops the host after the answer is sent.
  - `X-Jmac-Version` header on `/health/*` answers.
- `Program.cs`: wires the above; no `MapOpenApi()` in `Local` (no anonymous API description).
- Tests share `tests/Jmac.Api.IntegrationTests/Infrastructure/LocalApiFactory.cs` (moved out of `LocalIdentityTests`, which now uses it); the test project gets the `ApiDll` path for process tests.

### Decisions / deviations (plan 06 §3.3 and AGENTS.md rule 10 updated)
- The Host check compares host names, not ports (a rebinding page always brings its own host name).
- `GET /api/v1/stages` stays anonymous: stage names, colours and icons, no user data; listed with that reason in the allowlist of the guard test. Other anonymous endpoints from not-yet-merged tasks must be added there at merge time: LE-06's signed `/api/v1/storage/{**key}` and LE-10's web app fallback (the merge will make the guard test fail until they are listed — intended).
- The shutdown policy accepts any owner token; when LE-09 issues browser/extension tokens it must make sure those cannot call shutdown (e.g. a client-id claim the policy refuses).

### Tests
- `LocalNetworkTests` (in-process, real `Local` host): foreign Host names (`evil.example`, `evil.example:47820`, `192.168.1.10`, `[::1]`) → 400; `127.0.0.1:47820`, `localhost:47820`, `localhost` → 200; foreign origins (`http://evil.example`, `http://localhost:3000`, `null`, an unregistered extension) → 403 even with the right secret, no CORS header; own origin and a registered extension accepted, CORS headers on the answer and the preflight; 5 wrong secrets then even the right one → 429; **every anonymous endpoint listed** and compared with the allowlist; shutdown: anonymous 401, non-owner token 403, owner 202 and the host stops; `X-Jmac-Version` on `/health/live`, no `/openapi/v1.json`.
- `LocalProcessTests` (the API's build output started with `dotnet` on a free port against the test database): reachable on 127.0.0.1, **connection refused on the computer's network address**; a port already held by a `TcpListener` → exit code 3 and the log line; owner token + shutdown → the process exits with 0.
- The guard test found one real case on its first run (`GET /api/v1/stages`) — decided above.

### Sabotage proofs (one per rule, each on the committed code, rebuilt, tests run, restored with `git checkout -- <file>`)
1. Any host allowed → `A_request_for_another_host_name_is_refused` failed for all 4 hosts.
2. Registered-origin check skipped → `A_foreign_origin_is_refused_before_routing_even_with_the_right_secret` failed for all 4 origins.
3. Rate limit removed from the token exchange → `Guessing_the_secret_is_stopped_after_five_tries_even_for_the_right_one` failed.
4. Kestrel on `IPAddress.Any` → `The_api_listens_on_loopback_only` failed (and the taken-port test, since the API could start).
5. Taken port not recognised → `A_taken_port_ends_the_api_with_its_exit_code_and_a_clear_line` failed.
6. Shutdown open to any signed-in caller → `The_owner_shuts_the_api_down_and_nobody_else_can` failed.
7. Shutdown made anonymous → the shutdown test and `Only_the_health_probes_and_the_token_exchange_are_open_without_a_token` failed.
After the last restore: `git status` clean, clean build 0 errors.

### Local checks
- `dotnet format --verify-no-changes` ✔ · `dotnet build -c Release` ✔ (0 warnings) · `pnpm turbo run build test lint` ✔ 15/15.
- `dotnet test -c Release`: Api.IntegrationTests ✔, Desktop.Infrastructure.IntegrationTests ✔, Mcp.IntegrationTests ✔, Architecture ✔, SharedKernel ✔, Desktop.Core ✔ (3 skipped: live Gemini, live Claude Code, symlinks). **Jmac.PdfRenderer.IntegrationTests hung for 22 minutes in the parallel run** (Playwright's node process idle); I stopped only its test process of this worktree by PID (the Playwright node process ended with it) and ran the project alone: 20/20 passed in seconds. Same hang seen once in the LE-00 run; it looks like contention when all suites run at once, not this change (LE-08 does not touch the renderer) — noted in LE-18.

For the reviewer: the process tests need the API's own build output (`dotnet build -c Release` first); they start real processes on free ports and stop them.

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (gemini)

**24.11.2026 (gemini).** Reviewed `0623af2` (`feat/local-network-surface`, worktree `C:\dev\jmac-wt\LE-08`).

### Checks run
- `dotnet format --verify-no-changes` ✔
- `dotnet build -c Release` ✔ (0 warnings, 0 errors)
- `dotnet test tests/Jmac.Api.IntegrationTests/Jmac.Api.IntegrationTests.csproj -c Release --no-build --filter "FullyQualifiedName~LocalNetworkTests|FullyQualifiedName~LocalProcessTests|FullyQualifiedName~LocalIdentityTests"` ✔ (34/34 passed)
- `dotnet test tests/Jmac.ArchitectureTests/Jmac.ArchitectureTests.csproj -c Release --no-build` ✔ (10/10 passed)
- `pnpm turbo run build test lint` ✔ (15/15)
- Not re-run: full solution `dotnet test` (the non-Local API tests and `Jmac.PdfRenderer.IntegrationTests`; author ran all projects).

### Sabotage repeated
- Bypassed the foreign-origin check in `src/backend/Jmac.Api/Local/LocalNetwork.cs:118` (added `&& origin.Length == 0` so non-empty foreign origins pass through).
- Ran `A_foreign_origin_is_refused_before_routing_even_with_the_right_secret`: all 4 cases (`http://evil.example`, `http://localhost:3000`, `null`, unregistered `chrome-extension://…`) failed (`Expected: Forbidden, Actual: OK` at `LocalNetworkTests.cs:135`).
- Restored with `git checkout -- .`, verified `git status --short` clean and `dotnet build -c Release` clean.

### Findings

1. **`[important]` Local-only plan and agent file mentioned in versioned files** — `src/backend/Jmac.Api/Local/LocalNetwork.cs:35` and `tests/Jmac.Api.IntegrationTests/LocalNetworkTests.cs:17`.
   - Both XML doc comments contain `(plan 06 §3.3, AGENTS.md rule 10)`.
   - Failure scenario: breaks the top-level repository rule (*"never mention plans, agent files or AI tools in commit messages, PRs, `.gitignore`, README or any other versioned file"*) — pushing this commit would leak references to the excluded `docs/plans/` and `AGENTS.md` files into git history.
   - Fix: rephrase both summaries without referencing `plan 06` or `AGENTS.md`.

2. **`[nit]` `RunLocalAsync` does not dispose `app` on normal shutdown** — `src/backend/Jmac.Api/Local/LocalNetwork.cs:159-176`.
   - `app.RunAsync()` disposes the host in a `finally` block after `WaitForShutdownAsync()`; `RunLocalAsync` calls `await app.DisposeAsync()` only inside the `AddressInUseException` catch branch, so singleton `IDisposable`/`IAsyncDisposable` services (loggers, Data Protection, and later SQLite / Playwright browser singletons) are not disposed on graceful shutdown (`POST /api/v1/local/shutdown` or SIGTERM). Wrapping `StartAsync` + `WaitForShutdownAsync` in `try { ... } finally { await app.DisposeAsync(); }` matches `RunAsync`.

3. **`[nit]` `ASPNETCORE_URLS` override is not exercised in the process test** — `tests/Jmac.Api.IntegrationTests/LocalProcessTests.cs:67`.
   - `LocalNetwork.cs:72` notes that `ConfigureKestrel` overrides `ASPNETCORE_URLS`, but `LocalProcessTests.Start` clears `ASPNETCORE_URLS` to `""`. Setting it to a non-loopback address (e.g. `http://0.0.0.0:59999`) in the process test would verify the override directly.

### Verdict
The network surface implementation and tests are thorough and clean, but finding #1 breaks a hard repository rule in versioned files. Returning to `repair`.

### Author response to round 1 (claude, commit `3c69b39`)
1. → fixed in `3c69b39`: both XML comments no longer mention the plan or the agent file (`LocalNetwork.cs` summary, `LocalNetworkTests` summary). I also searched the whole diffs of LE-08 and LE-10 (and their commit messages) for plan, agent-file, task-id and AI-tool references: these two were the only ones.
2. → fixed in `3c69b39`: `RunLocalAsync` now disposes the host in a `finally` on every way out (normal shutdown, shutdown endpoint, taken port), like `RunAsync`. Not covered by a new test — disposal of singletons is not observable from the outside without test-only hooks; the existing process tests still show the clean exit (0) after the shutdown endpoint and exit code 3 on a taken port.
3. → fixed in `3c69b39`: the process tests now start the API with `ASPNETCORE_URLS=http://0.0.0.0:<port>`, so `The_api_listens_on_loopback_only` proves that the loopback binding overrides it. Sabotage: removed the `ConfigureKestrel(... Listen(IPAddress.Loopback, port))` line → `The_api_listens_on_loopback_only` failed (`Expected: typeof(SocketException)` — the connection on the network address succeeded) and the taken-port test failed (the API bound 0.0.0.0 next to the loopback listener); restored with `git checkout -- <file>`, rebuilt clean.

Re-checked after `3c69b39`: `dotnet format --verify-no-changes` ✔ · `dotnet build -c Release` ✔ 0 warnings · `dotnet test -c Release` ✔ 792 total, 789 passed, 0 failed, 3 skipped (PDF renderer included) · `pnpm turbo run build test lint` ✔ 15/15. Worktree clean.

## Review round 2 (gemini)

**24.11.2026 (gemini).** Checked repair commit `3c69b39` (`git diff 0623af2..HEAD`, worktree `C:\dev\jmac-wt\LE-08`).

### Verification of round 1 findings
1. **`[important]` Plan / agent-file references in versioned files** — verified fixed in `3c69b39`; grepped full `main...HEAD` diff for `plan 06`, `AGENTS.md`, `LE-*`, `claude`, `gemini` → 0 matches.
2. **`[nit]` `RunLocalAsync` host disposal** — verified fixed in `3c69b39` (`try { ... } finally { await app.DisposeAsync(); }`).
3. **`[nit]` `ASPNETCORE_URLS` override in process test** — verified fixed in `3c69b39` (`ASPNETCORE_URLS=http://0.0.0.0:<port>`).

### Checks run (round 2 scope)
- `dotnet format --verify-no-changes` ✔
- `dotnet build -c Release` ✔ (0 warnings, 0 errors)
- `dotnet test tests/Jmac.Api.IntegrationTests/Jmac.Api.IntegrationTests.csproj -c Release --no-build --filter "FullyQualifiedName~LocalNetworkTests|FullyQualifiedName~LocalProcessTests"` ✔ (19/19 passed)
- Sabotage repeated: removed `ConfigureKestrel(kestrel => kestrel.Listen(IPAddress.Loopback, port))` in `LocalNetwork.cs:73` so `ASPNETCORE_URLS=http://0.0.0.0:<port>` took effect → `LocalProcessTests.The_api_listens_on_loopback_only` failed (`Assert.Throws() Failure: No exception was thrown` at `LocalProcessTests.cs:135`). Restored with `git checkout -- .`, verified `git status --short` clean and `dotnet build -c Release` clean.
- Not re-run: full solution test suite and `pnpm` (unchanged since round 1; author ran full suite after `3c69b39`).

### Verdict
All round 1 findings are resolved with no regressions. Status → `done` (ready for owner merge).
