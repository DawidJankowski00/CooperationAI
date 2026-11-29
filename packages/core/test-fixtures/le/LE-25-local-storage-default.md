---
id: LE-25
title: Enable LocalFileStorage by default in the Local environment
status: done
author: gemini
reviewer: claude
depends_on: [LE-06, LE-07]
blocked_by: []
branch: fix/local-storage-default
worktree: C:\dev\jmac-wt\LE-25
files: [src/backend/Jmac.Api/appsettings.Local.json, src/backend/Jmac.Api/Program.cs, src/backend/Jmac.Infrastructure/Files/**, tests/Jmac.Api.IntegrationTests/**]
estimate: 0.25d
round: 0
merged: 58ac3dd
blocked_reason:
---

# LE-25 — Enable LocalFileStorage by default in the Local environment

Found during LE-21 end-to-end check on the installed Windows `Setup.exe`.

## Goal

When `Jmac.Api` runs with `ASPNETCORE_ENVIRONMENT=Local` and `Local__DataDirectory` (without any `Storage:*` overrides), it uses `LocalFileStorage` under `<Local:DataDirectory>/server/files` and maps `/api/v1/storage/*`.

## Scope

- Set `"Storage": { "Provider": "Local" }` in `src/backend/Jmac.Api/appsettings.Local.json` (or force local storage when `builder.Environment.IsLocal()`).
- When `builder.Environment.IsLocal()` and `Storage:RootPath` is not explicitly set, default `LocalStorageOptions.RootPath` to `Path.Combine(localOptions.ServerDirectory, "files")` so `Local__DataDirectory` controls both the SQLite DB and the file store.
- Add an integration test booting `Jmac.Api` in `Local` with only `Local:DataDirectory` (no `Storage:*` config overrides) that uploads a file through `/api/v1/offers/{id}/files/upload-url` + `/storage` `PUT` + `/confirm` + `GET`, and renders a CV PDF via `/api/v1/cvs/{id}/versions/1/pdf`.

## Definition of done (besides the common one)

- Sabotage: removing `Storage:Provider=Local` fails the new `Local`-environment integration test.

## Notes

- **From the LE-21 review:** `LocalStorageOptions.ResolveRootPath` (`Jmac.Infrastructure/Files/LocalStorageOptions.cs`) has its own copy of the default data folder and ignores `Local:DataDirectory`: derive the root from `Local:DataDirectory` (`server/files`) and use `Jmac.SharedKernel.Local.LocalDataPaths` for the default, so a run with another data folder never writes into the default one. After the fix, re-check items 5 (file upload/download) and 6 (PDF) of `docs/quality/local-edition-check.md` on an installed build and update the document.

## Log (author)

- Commit `9e9e605` on `fix/local-storage-default`:
  - `src/backend/Jmac.Api/appsettings.Local.json`: set `"Storage": { "Provider": "Local" }` so `LocalFileStorage` and `/api/v1/storage/*` are enabled by default in the `Local` environment.
  - `src/backend/Jmac.Infrastructure/Files/LocalStorageOptions.cs`: replaced the duplicated OS path switch in `ResolveRootPath()` with `Jmac.SharedKernel.Local.LocalDataPaths.DefaultDataDirectory()`.
  - `src/backend/Jmac.Infrastructure/Files/FileStorageExtensions.cs`: when `Storage:RootPath` is unset and `Local:DataDirectory` is set, defaults `LocalStorageOptions.RootPath` to `<Local:DataDirectory>/server/files`.
  - `tests/Jmac.Api.IntegrationTests/LocalStorageDefaultTests.cs`: added integration test booting `Jmac.Api` in `Local` with only `Local:DataDirectory` (no `Storage:*` overrides), verifying offer file upload (`upload-url` → `PUT` 201 → `confirm` → `download-url` → `GET` identical bytes under `<Local:DataDirectory>/server/files`) and CV PDF rendering (`POST /api/v1/cvs/{id}/versions/1/pdf` → `%PDF-` download).
  - `docs/quality/local-edition-check.md`: updated items 5 and 6 to **Pass** with re-verified evidence and moved the bug to `## Issues found and resolved`.
- **Sabotage proof**: removed `"Storage": { "Provider": "Local" }` from `appsettings.Local.json` → `LocalStorageDefaultTests` failed (`Expected: OK, Actual: InternalServerError`, exit code 2); restored cleanly.
- **Published `Jmac.Api.exe` + `wwwroot` re-verification (`ASPNETCORE_ENVIRONMENT=Local`, `Local__DataDirectory=<temp>`)**:
  - Item 5 (offer files): `uploadUrl=200`, `PUT=201`, `confirm=200`, `downloadMatch=True`, `filesInDataDir=1`.
  - Item 6 (real headless Edge PDF): `createCv=201`, `renderPdf=200`, `pdfHeader='%PDF-'`, `pdfBytes=12675`, `filesInDataDir=1`.
- **Local checks**:
  - `dotnet format --verify-no-changes`: pass
  - `dotnet build -c Release`: 0 warnings, 0 errors
  - `dotnet test tests/Jmac.Api.IntegrationTests -c Release --no-build --filter "FullyQualifiedName~Local"`: 66/66 passed (including `LocalStorageDefaultTests`)
  - `dotnet test tests/Jmac.ArchitectureTests -c Release --no-build`: 14/14 passed
  - `dotnet test tests/Jmac.SharedKernel.Tests -c Release --no-build`: 72/72 passed
  - `dotnet test tests/Jmac.Desktop.Core.Tests -c Release --no-build`: 263/263 passed
  - `pnpm turbo run build test lint`: 15/15 passed

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (claude)

Reviewed `9e9e605` (`git diff main...HEAD`, base `b16b515`). `dotnet format --verify-no-changes` OK, `dotnet build -c Release` and the desktop solution OK (0 warnings); the author ran a filtered set, so I ran the full `dotnet test -c Release --max-parallel-test-modules 3`: 945 total, 942 passed, 3 skipped (live AI).

Checked: `Storage:Provider=Local` only in `appsettings.Local.json` (other environments unchanged); the root comes from `Local:DataDirectory` (`server/files`) and otherwise from `LocalDataPaths` — the last copy of the data folder rule is gone; the test boots the `Local` environment with no `Storage:*` setting and covers file upload/download and the PDF; items 5 and 6 of the checklist re-verified on the published API.

Sabotage: the `Local:DataDirectory` derivation removed (`FileStorageExtensions.cs`, root left to the default) → `Local_environment_uses_local_file_storage_under_data_directory_by_default` fails. Restored, green.

**Nit (no `important` finding):**
1. That sabotage also showed the test's failure mode: with the derivation broken, the test **wrote into the developer's real data folder** (`%LocalAppData%Jmac.DesktopJmac.DesktopDataserveriles` and `storage-signing.key` appeared; removed by me — the folder had no `server/` before, the owner's `jmac.db` was untouched). Make the test fail before any write: assert first that the resolved root (`IOptions<LocalStorageOptions>`.`ResolveRootPath()`) is inside `_dataDir`, or point `Storage:SigningKeyPath`-style defaults at the temp folder, so a regression never touches a developer's data.

Verdict: **done**.
