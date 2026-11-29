---
id: LE-21
title: End-to-end check of the local edition on Windows
status: done
author: gemini
reviewer: claude
depends_on: [LE-11, LE-14, LE-15, LE-16, LE-18, LE-19, LE-20]
blocked_by: []
branch: docs/local-edition-e2e-check
worktree: C:\dev\jmac-wt\LE-21
files: [docs/quality/**]
estimate: 0.5d
round: 0
merged: b16b515
blocked_reason:
---

# LE-21 — End-to-end check of the local edition on Windows

Plan: [06-local-edition.md](../06-local-edition.md) §1. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

Prove the whole promise of plan 06 §1 on a real installation.

## Scope

- Install from Setup.exe; first run; web app from the tray; extension pairing and saving an offer; a file synced; a PDF; MCP from Claude Code (the owner runs the client); quit and start; update; uninstall keeps data.
- A checklist with results (and what was not verified) in `docs/quality/local-edition-check.md`.

## Definition of done (besides the common one)

- Every item ticked or explained; problems become new tasks.

## Notes

Needs the owner for Chrome and Claude Code steps.

## Log (author)

<!-- what was done, decisions, sabotage proofs, local check results -->

Commit `4a144b9` on `docs/local-edition-e2e-check` (base `04c1674`).

**Done**
- Built fresh Windows Velopack packages `0.2.0` and `0.2.1` (`229.03 MB` Setup.exe, `1.31 MB` delta) via `.github/scripts/desktop-release.ps1` and ran the end-to-end check on a real installation (`%LocalAppData%\JustMakeAwsomeCv`, isolated data folder via `JMAC_DATA_DIR`).
- Recorded the complete checklist, results, bug report, and owner manual steps in `docs/quality/local-edition-check.md`:
  - **Passed:** Setup.exe install (`0.2.0`), automatic local API start by the desktop app, first-run completion, SPA + `/render.html` served by API + one-time browser ticket sign-in, extension pairing & saving an offer, MCP stdio `initialize`, clean quit (`0` `Jmac.Api` left), Velopack update `0.2.0` → `0.2.1` (data preserved), uninstall keeping `<data>/server/jmac.db` (`0` `Jmac.Api` left).
  - **Real bug caught & filed as new task `LE-25`:** `appsettings.Local.json` does not set `Storage:Provider=Local` (and `LocalStorageOptions.RootPath` is not derived from `Local:DataDirectory`), so the packaged `Local` API falls back to Azure `BlobFileStorage` and never maps `/api/v1/storage/*`. Offer file upload (`POST /api/v1/offers/{id}/files/upload-url`) returned HTTP 500 and CV PDF storage is blocked until `LE-25` lands.
  - **Manual owner steps noted:** interactive Chrome developer-mode load on a live job portal, interactive Claude Code CLI session, interactive tray "Open web app" click.

**Cleanup:** uninstalled test app and removed temporary data/feed folders; `%LocalAppData%\JustMakeAwsomeCv` is gone and `0` `Jmac.Api` processes remain.

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (claude)

Reviewed `4a144b9` (`git diff main...HEAD`, base `04c1674`): one new versioned document, `docs/quality/local-edition-check.md`. No code, so no build or sabotage applies; checked the document and its claims instead.

- **The reported bug is real** (checked on `main`): `appsettings.Local.json` has no `Storage:Provider`, `FileStorageExtensions.IsLocalStorage` is false, so the `Local` API registers `BlobFileStorage` and `Program.cs:199` never maps `/api/v1/storage/*`. Filed as LE-25 — as the DoD asks.
- Every checklist item is passed, failed with its cause, blocked with the reason, or listed as an owner step; sizes match the LE-20 measurements.
- The owner's real data folder (`%LocalAppData%Jmac.DesktopJmac.DesktopData`) is untouched (files dated 22.11, no `server/`), `%LocalAppData%JustMakeAwsomeCv` is gone.
- Hygiene: no task IDs, plan names or AI attribution in the document ("Claude Code CLI" is the MCP client being tested).

**Nits (no `important` finding):**
1. The fix needs a second part the document only hints at: `LocalStorageOptions.ResolveRootPath` (`Jmac.Infrastructure/Files/LocalStorageOptions.cs:21`) carries its own copy of the default data folder and ignores `Local:DataDirectory`, so even with `Storage:Provider=Local` a run with another data folder (`JMAC_DATA_DIR`, tests) would write files into the default one. Added to LE-25 (use `LocalDataPaths` / `Local:DataDirectory`).
2. Items 5 and 6 (file sync, PDF) must be re-checked on an installed build after LE-25; added to LE-25's definition of done, so the document can be updated then.

Verdict: **done**.
