---
id: LE-24
title: Remove the cloud code (SQL Server, Azure, Entra, PDF service)
status: done
author: gemini
reviewer: claude
depends_on: [LE-21]
blocked_by: []
branch: chore/remove-cloud-code
worktree: C:\dev\jmac-wt\LE-24
files: [src/backend/**, infra/**, .github/workflows/deploy.yml, src/backend/Jmac.PdfRenderer/**, apps/web/src/shared/auth/msalAuth.ts, src/desktop/Jmac.Desktop.Infrastructure/Auth/**, apps/extension/**, docs/plans/01-05]
estimate: 1d
round: 1
merged: b264b86
blocked_reason:
---

# LE-24 — Remove the cloud code (SQL Server, Azure, Entra, PDF service)

Plan: [06-local-edition.md](../06-local-edition.md) §11 Q1, §12. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

One code path: the local edition.

## Scope

- Remove the SQL Server provider leftovers, Blob storage, Entra/MSAL (API, web, desktop, extension, MCP), `infra/` Bicep, the deploy workflow, `Jmac.PdfRenderer` and its tests, Azurite from tests; the Aspire AppHost reduced to API + web.
- Update the replaced sections of plans 01–05 (plan 06 §12) and the `Commands` of AGENTS.md.
- Workflows stay disabled.

## Definition of done (besides the common one)

- All checks green; no reference to Azure, Entra or SQL Server left outside history docs (grep in the Log).

## Notes

Only after Q1 = SQLite only.

## Log (author)

- Commit `74f57e2` on `chore/remove-cloud-code` (`104 files changed, 255 insertions(+), 3006 deletions(-)`):
  - **Backend & storage**: removed `BlobFileStorage.cs`, `Azure.Storage.Blobs`, `Aspire.Azure.Storage.Blobs`, `Azure.Monitor.OpenTelemetry.AspNetCore` (`ServiceDefaultsExtensions.cs`), `BinaryData` from `IFileStorage` (replaced with `ReadOnlyMemory<byte>`), and `Azure.RequestFailedException` catch in `FileEndpoints.cs`. `LocalFileStorage` + `/api/v1/storage/*` are now unconditionally registered and derive `RootPath` from `Local:DataDirectory` (`<data>/server/files`) or `LocalDataPaths.DefaultDataDirectory()`.
  - **PDF service**: deleted `src/backend/Jmac.PdfRenderer/` and `tests/Jmac.PdfRenderer.IntegrationTests/`, removed them from `JustMakeAwsomeCv.slnx`, removed `HttpPdfRenderer`/`PdfRendererOptions` from `Jmac.Modules.Cv`, removed `Microsoft.Playwright` from `Directory.Packages.props`, and made `InstalledBrowserPdfRenderer` the sole `IPdfRenderer`.
  - **Entra / MSAL removal across all clients**:
    - Web (`apps/web`): removed `@azure/msal-browser`, `msalAuth.ts`, `public/staticwebapp.config.json`, `VITE_AUTH_*` env vars, MSAL branch in `createAuthService`/`SignInPage`, and updated `SignInPage.test.tsx` + i18n strings.
    - Desktop (`src/desktop`) & MCP (`src/mcp`): removed `Microsoft.Identity.Client` and `Microsoft.Identity.Client.Extensions.Msal`, removed MSAL from `AuthService.cs`, `JmacApi.cs`, `DesktopOptions.cs`, `MauiProgram.cs`, `Program.cs`, and simplified `SharedConnection` to `SharedConnection(Uri ApiBaseUrl)`.
    - Extension (`apps/extension`): removed `entra` auth mode, `entra.test.ts`, `JMAC_ENTRA_*`, `identity` permission and Entra host permissions from `wxt.config.ts`/`build-config.ts`/`auth.ts`/`config.ts`/`messages.ts`/`README.md`.
  - **Infra, deploy, AppHost & tests**: deleted `infra/`, `.github/workflows/deploy.yml`, `docs/setup/azure.md`; simplified `Jmac.AppHost` to API (SQLite + local files) + Vite web app; removed `Testcontainers.Azurite` and `Respawn` from `Directory.Packages.props` and all test projects; switched `ApiFactory` to `LocalFileStorage` + in-memory `FakePdfRenderer` (all integration tests now run without Docker). Workflows stay disabled.
  - **Local plans & AGENTS.md** (in main checkout, excluded from git): added local-edition superseded notes to `docs/plans/01-database.md` … `05-mcp-server.md` and updated `## Commands` in `AGENTS.md`.
- **Grep audit** (`git grep -i -n -E "SqlServer|UseSqlServer|Microsoft\.Data\.SqlClient|Azure\.Storage|Azure\.Monitor|BlobFileStorage|Azurite|\bEntra\b|msal|Microsoft\.Identity\.Client|Jmac\.PdfRenderer|Testcontainers" -- src/ apps/ packages/ Directory.Packages.props JustMakeAwsomeCv.slnx` excluding skill catalogue seed/CV sample fixtures): **0 hits** (`GREP_AUDIT_ZERO_HITS`).
- **Local checks**:
  - `dotnet format --verify-no-changes JustMakeAwsomeCv.slnx`: pass
  - `dotnet build -c Release JustMakeAwsomeCv.slnx`: 0 warnings, 0 errors
  - `dotnet build -c Release src/desktop/Jmac.Desktop.slnx`: 0 warnings, 0 errors
  - `dotnet test -c Release --no-build --max-parallel-test-modules 3 JustMakeAwsomeCv.slnx` (+ `CrossUserIsolationTests` re-run after fixing `factory.CreateClient()`): **916/916 passed** across all 6 test assemblies (3 skipped: Windows symlink privilege, live Gemini eval, live Claude CLI; zero Docker required)
  - `pnpm turbo run build test lint`: 15/15 passed (all 117 web tests + extension + packages)
- **Repair round 1** (commit `25c8e6b` on `chore/remove-cloud-code`):
  - Finding 1 (`important` — conflict with `main` / LE-25): fixed in `25c8e6b` — merged `main` (`58ac3dd`) into `chore/remove-cloud-code`, resolved `FileStorageExtensions.cs` and `LocalStorageOptions.cs` keeping LE-25's `Local:DataDirectory` → `server/files` rule, `LocalDataPaths.DefaultDataDirectory()`, and `LocalStorageDefaultTests.cs`, and re-ran the full test suite.
  - Finding 2 (`important` — incomplete DoD grep, broken CI workflows & README): fixed in `25c8e6b` — removed the `infra` Bicep job from `.github/workflows/ci.yml` and `.github/scripts/changed-areas.mjs`, updated `.github/workflows/integration.yml` to run on SQLite + local file storage without SQL Server/Azurite/`Jmac.PdfRenderer` (workflows remain disabled), synced `README.md` with the local-edition README (same as LE-22 so there is no conflict on merge, zero broken links), updated `docs/setup/desktop-release.md` (removed Entra section & broken `azure.md` link), updated `tests/load/README.md`, and cleaned remaining stale comments in test files.
  - Finding 3 (`nit` — `x-ms-blob-type: BlockBlob` in web test): fixed in `25c8e6b` — updated `apps/web/src/test/fakeOffersApi.ts` and `apps/web/src/features/offers/Offers.test.tsx` to use `Content-Type` only.
  - **Whole-tree grep audit**:
    - Command: `git grep -i -n -E "SqlServer|UseSqlServer|Microsoft\.Data\.SqlClient|Azure\.Storage|Azure\.Monitor|BlobFileStorage|Azurite|\bEntra\b|msal|Microsoft\.Identity\.Client|Jmac\.PdfRenderer|Testcontainers|infra/main\.bicep|docs/setup/azure\.md" -- ":!pnpm-lock.yaml" ":!packages/cv-engine/src/legacy/stacks.js" ":!packages/cv-engine/src/model.ts" ":!src/backend/Jmac.Modules.Profile/Seed/skills.json" ":!src/backend/Jmac.Modules.Profile/Persistence/Migrations/*" ":!tests/fixtures/*" ":!docs/security/*" ":!docs/quality/*" ":!apps/web/src/features/profile/Profile.test.tsx" ":!tests/Jmac.Api.IntegrationTests/ProfileEndpointTests.cs" ":!tests/Jmac.ArchitectureTests/DesktopLayerTests.cs"`
    - Result: **0 hits**.
  - **Full verification after merge**:
    - `dotnet format --verify-no-changes JustMakeAwsomeCv.slnx`: pass
    - `dotnet build -c Release JustMakeAwsomeCv.slnx`: 0 warnings, 0 errors
    - `dotnet test -c Release --no-build --max-parallel-test-modules 3 JustMakeAwsomeCv.slnx`: **all 6 test assemblies passed** (including `LocalStorageDefaultTests`, 0 failures, zero Docker)
    - `pnpm turbo run build test lint`: **15/15 passed**

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (claude)

Reviewed `74f57e2` (`git diff main...HEAD`, base `b16b515`). `dotnet format --verify-no-changes` OK, `dotnet build -c Release` and the desktop solution OK (0 warnings), `dotnet test -c Release --max-parallel-test-modules 3` 919 total, 916 passed, 3 skipped, no Docker; `pnpm turbo run build test lint` 15/15.

Checked: outside the `Local` environment the API still requires `Auth` configuration at start and cannot validate any token without an issuer, so removing Entra leaves no unauthenticated path; rule 10 tests unchanged and green; `InstalledBrowserPdfRenderer` is the only renderer; tests no longer need Azurite.

Sabotage: `LocalFileStorage.PutAsync` storing empty content → `CvPdfEndpointTests` (3 tests) fail. Restored, green.

**1. important — the branch conflicts with main.** It starts at `b16b515`; LE-25 (`58ac3dd`) changed the same lines: `git merge-tree main HEAD` reports conflicts in `Jmac.Infrastructure/Files/FileStorageExtensions.cs` and `LocalStorageOptions.cs`. Merge `main` in, keep LE-25's `Local:DataDirectory` → `server/files` rule and its `LocalStorageDefaultTests` (they must still fail when the root falls back to the default folder), and run the full suite after the merge.

**2. important — the DoD grep is incomplete: cloud references remain where they break things.** The Log's grep covered `src/ apps/ packages/` only. Outside them:
- `.github/workflows/ci.yml:122–123` lints `infra/main.bicep`, which this commit deletes; `.github/workflows/integration.yml:60–128` pulls SQL Server and Azurite and runs `Jmac.PdfRenderer` (deleted) — the owner wants to run CI once on the final PR, and both workflows would fail on files that no longer exist. Remove those jobs/steps (workflows stay disabled).
- `README.md:88` links `docs/setup/azure.md`, deleted here (broken link); `README.md:9–11,29,36,83` still describe Azure, SQL Server, Azurite and the PDF service. LE-22 (in repair) rewrites the README; agree who changes which lines so the two merges do not undo each other — at minimum the broken link and the removed components must be gone after both.
- Re-run the grep over the whole tree (excluding history docs and test fixtures) and put the command and its result in the Log.

**3. nit — Blob-only headers still sent.** The web app's upload still sends `x-ms-blob-type: BlockBlob` (`apps/web/src/features/offers/Offers.test.tsx:228` expects it); `LocalFileStorage` ignores it. Harmless, but it is Azure Blob protocol left in the client.

Verdict: **repair** (findings 1 and 2).

## Review round 2 (claude)

Checked repair `25c8e6b` (merge of `main` 58ac3dd + changes). `git merge-tree` against today's `main` (`ec4127f`, with LE-22): no conflicts; `README.md` is identical to main's. Format OK, `dotnet build -c Release` and the desktop solution OK (0 warnings); `Jmac.Api.IntegrationTests` (the tests the merge touched) run three times in full.

1. **important (conflict with LE-25)** — fixed: LE-25's rule kept (`FileStorageExtensions.cs:26`, `<Local:DataDirectory>/server/files`), `LocalStorageDefaultTests` present. Sabotage of the resolution (subfolder `other` instead of `files`, chosen so nothing can fall back to the owner's real data folder) → `Local_environment_uses_local_file_storage_under_data_directory_by_default` fails. Restored, green. The owner's real data folder gained nothing during these runs.
2. **important (cloud references)** — fixed: the Bicep job is gone from `ci.yml` (and `changed-areas.mjs`), `integration.yml` runs on SQLite and local files without SQL Server, Azurite or the PDF service, the broken `azure.md` link and the Entra section of `desktop-release.md` are gone. Remaining "Azure" words are "no Azure" in the README and two optional third-party services in `desktop-release.md` (an https update host, Trusted Signing) — not cloud code.
3. **nit (Blob header)** — fixed.

**Not from this repair (new task LE-26):** in the first of three full runs `CvPdfEndpointTests.Two_requests_at_the_same_time_both_get_the_pdf` failed once (passed in the next two full runs and 5 isolated runs). Likely cause: `LocalFileStorage` replaces the target with `File.Move(…, overwrite: true)` while reads open it with `FileShare.Read` only — on Windows a replace during a read fails. That is LE-06 code the switch of the test host to local storage exposed; filed as LE-26 rather than blocking this task (round 2 rule).

Verdict: **done**.

## After the merge (claude, 25.11.2026)

The full check on main after b264b86 found that `Program.cs:29–45` (this task) writes Data Protection keys into the default data folder outside the `Local` environment, including during `dotnet build` (OpenAPI generation) — missed in both review rounds. Filed as LE-27. Also in that run: `CvPdfEndpointTests.Two_requests_at_the_same_time_both_get_the_pdf` failed again (LE-26) and `Jmac.Mcp.IntegrationTests.ServerProcessTests.Syncs_with_the_account_the_desktop_app_connects_to_and_never_signs_in_by_itself` failed once in teardown (`jmac.db` still open while deleting the temp folder); both test projects passed when run again on their own.
