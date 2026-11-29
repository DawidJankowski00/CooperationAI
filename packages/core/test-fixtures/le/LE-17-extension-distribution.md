---
id: LE-17
title: Extension distribution from the desktop app
status: done
author: gemini
reviewer: claude
depends_on: [LE-14, LE-16]
blocked_by: []
branch: feat/extension-distribution
worktree: C:\dev\jmac-wt\LE-17
files: [src/desktop/Jmac.Desktop/**, src/desktop/Jmac.Desktop.Core/**, docs/extension/**]
estimate: 0.5d
round: 0
merged: 2869c36
blocked_reason:
---

# LE-17 — Extension distribution from the desktop app

Plan: [06-local-edition.md](../06-local-edition.md) §9 (extension distribution). Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

The user installs the extension with one click in Chrome.

## Scope

**Changed 24.11.2026 (owner: no store account):** developer mode only. The desktop app writes the built unpacked extension (local flavour) into `<data>/extension`, keeps it current after updates, and Settings → "Install the extension" opens `chrome://extensions` instructions: turn on developer mode, "Load unpacked", pick that folder (with screenshots/texts in EN and PL), plus a check that tells whether the extension has paired. The store listing and the registry key below are dropped.

Original scope (superseded):

- Store listing text and privacy text (docs) for an unlisted Chrome Web Store item.
- Settings → "Install the extension": opens its store page; on Windows can also write `HKCU\Software\Google\Chrome\Extensions\<id>` with the store `update_url` (asks first).
- Fallback until the listing exists: the app writes the unpacked extension into the data folder and shows the developer-mode steps.

## Definition of done (besides the common one)

- Tests for the registry writer (abstracted) and the fallback folder; user guide updated.

## Notes

Waits for Q4 (store developer account). Publishing on the store is done by the owner.

## Log (author)

<!-- what was done, decisions, sabotage proofs, local check results -->

Commit `6de366c` on `feat/extension-distribution` (base `04c1674`).

**Done**
- **Unpacked extension installer (`IExtensionSetup`, `ExtensionSetup.cs`, `DesktopOptions.ExtensionDirectory`, `MauiProgram.cs`):**
  - Copies the bundled local-edition unpacked extension from `<app>/extension` into `<data>/extension` (outside Velopack's version folder so Chrome's "Load unpacked" path stays stable across updates).
  - Skips rewriting when unchanged (relative path + length + `LastWriteTimeUtc` match), updates changed files, and prunes stale files and empty subdirectories left over from older versions. Runs in the background on app start (next to `IMcpServerSetup`) and when opening Settings.
- **Settings UI & pairing check (`SettingsViewModel.cs`, `SettingsPage.xaml`, EN/PL `Strings*.resx`):**
  - Added "Install the extension" button in Settings → Web app and browser extension, revealing step-by-step developer-mode instructions (`chrome://extensions` / `edge://extensions` → Developer mode → Load unpacked → `<data>/extension` → pairing code) in EN and PL.
  - Buttons: "Open extension folder", "Copy folder path", "Copy `chrome://extensions`", and "Check connection" (refreshes connected clients and reports whether an active `LocalClientKind.Extension` client is paired).
- **Release packaging & user guide:**
  - `.github/scripts/desktop-release.ps1` and `.github/workflows/desktop-release.yml` build `@jmac/extension` with `build:local` (848.88 kB) and copy `.output/chrome-mv3-local-edition` into `publish/extension/`.
  - Updated `docs/extension/user-guide.md` for local-edition developer-mode installation and pairing.

**Tests & Sabotage proofs** (each reverted, suite green after)
- `tests/Jmac.Desktop.Infrastructure.IntegrationTests/ExtensionSetupTests.cs` (2 tests: first install, unchanged no-op, update with changed files + stale-file/dir pruning; missing source returns `null`).
- `tests/Jmac.Desktop.Core.Tests/LocalSettingsViewModelTests.cs` (`Install_extension_exposes_folder_instructions_and_pairing_check`: verifies browser-only client is not counted as paired, instructions toggle, open/copy folder, copy `chrome://extensions`, and paired status updates after extension connects).
  1. Counted all `ConnectedClients` instead of filtering `ClientKind == LocalClientKind.Extension` in `SettingsViewModel.UpdateExtensionPairStatus` → `Install_extension_exposes_folder_instructions_and_pairing_check` failed (`Expected: False, Actual: True`).
  2. Removed stale-file deletion loop in `ExtensionSetup.Install` → `Copies_unpacked_extension_skips_when_current_and_prunes_stale_files_on_update` failed (`Expected: False, Actual: True` on `old-chunk.js`).

**Local checks**
- `dotnet format --verify-no-changes` OK
- `dotnet build -c Release` and `Jmac.Desktop` (Release) OK (0 warnings, 0 errors)
- `pnpm turbo run build test lint` 15/15 passed; `pnpm turbo run build:local --filter=@jmac/extension` OK (848.88 kB)
- `Jmac.Desktop.Core.Tests` 263/263, `ExtensionSetupTests|LocalBackupRestoreTests` 4/4, `Jmac.ArchitectureTests` 14/14 passed.

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (claude)

Reviewed `6de366c` (`git diff main...HEAD`, base `04c1674`). `dotnet format --verify-no-changes` OK, `dotnet build -c Release` and the desktop solution OK (0 warnings), `Jmac.Desktop.Core.Tests` 263/263, `ExtensionSetupTests` 2/2.

Checked: the copy and the pruning stay inside `<data>/extension` (nothing else in the data folder is touched); the folder is outside the Velopack version folder, so "Load unpacked" keeps working after updates; the local build keeps the manifest `key` (`JMAC_STORE` unset), so the extension ID — and the origin paired in LE-09 — does not change between versions; the pairing check counts only `Extension` clients; the release script builds `build:local` and adds `extension/`; no store listing or registry key (scope changed by the owner); EN/PL texts and the user guide updated (reload after an update is mentioned).

Sabotage: the "up to date" check made true whenever the folder has files (`ExtensionSetup.Install`) → `Copies_unpacked_extension_skips_when_current_and_prunes_stale_files_on_update` fails. Restored, green.

**Nits (no `important` finding):**
1. `ExtensionSetup.Install` updates the files in place: an interrupted copy (app closed during an update) leaves a mix of old and new files that Chrome loads until the next start repairs it. Copying into a sibling folder and swapping, or writing `manifest.json` last, would keep the folder consistent.
2. After the folder was updated (`ExtensionInstall.Updated`), Settings could say "click reload on chrome://extensions" — today only the guide says it.
3. The DoD item "tests for the registry writer" fell away with the owner's scope change; worth one line in the Log so the reviewer of LE-21 does not look for it.

Verdict: **done**.
