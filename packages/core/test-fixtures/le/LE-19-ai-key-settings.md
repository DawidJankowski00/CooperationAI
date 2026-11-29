---
id: LE-19
title: AI: the user's own Gemini key and quota settings
status: done
author: gemini
reviewer: claude
depends_on: [LE-07]
blocked_by: []
branch: feat/local-ai-key-settings
worktree: C:\dev\jmac-wt\LE-19
files: [src/backend/Jmac.Modules.Ai/**, src/backend/Jmac.Api/Local/**, src/desktop/Jmac.Desktop.Core/ViewModels/Settings*, apps/web/src/features/settings/**]
estimate: 1d
round: 0
merged: 06ad0cc
blocked_reason:
---

# LE-19 — AI: the user's own Gemini key and quota settings

Plan: [06-local-edition.md](../06-local-edition.md) §8, ADR 0051, AGENTS.md rules 4 and 9. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

The user pastes a Gemini key in the app and AI works; the key never leaves the data folder in clear text.

## Scope

- `PUT /local/settings/ai` (key), `GET` answers only set / not set; stored with Data Protection; the Gemini client picks up a new key without a restart.
- Per-user daily quota as a setting with a high default; provider limits unchanged.
- Desktop Settings → AI and the web app settings: key field, "Test", remove.

## Definition of done (besides the common one)

- Tests: the key is never in any log line (log capture), never in an answer, survives a restart; AI answers `ai_not_configured` without a key; WireMock Gemini call uses the new key after a change.

## Log (author)

**24.11.2026 (gemini).** Commit `ebac25b` on `feat/local-ai-key-settings`, worktree `C:\dev\jmac-wt\LE-19`.

### What was done
- **AI module (`src/backend/Jmac.Modules.Ai/`):**
  - Added `AiOptions.UserDailyRequestQuota` (`[Range(1, 100_000)]`, optional override; null keeps the per-user database column in the cloud build; set to `1000` in `appsettings.Local.json` while keeping provider limits unchanged). Updated `AiRunner.UserUsageAsync` to honor it.
  - Added `IGeminiApiKeyProvider` (default `OptionsGeminiApiKeyProvider`) and `IGeminiKeyTester` in `Providers/IGeminiApiKeyProvider.cs`.
  - Updated `AiChatClients` to resolve the current key via `IGeminiApiKeyProvider`, rebuild the `Google.GenAI.Client` (with its own `HttpClient` lifecycle) and evict cached `gemini:*` `IChatClient`s whenever the key changes or is cleared — no restart required — and implemented `IGeminiKeyTester.TestAsync` for minimal non-quota key verification.
- **Local API (`src/backend/Jmac.Api/Local/`):**
  - Added `LocalOptions.GeminiKeyPath` (`server/gemini-api.key`).
  - Added `LocalGeminiKeyStore` (`LocalAiSettings.cs`): stores the key protected via `IDataProtectionProvider` (`JustMakeAwsomeCv.Local.GeminiApiKey.v1`, DPAPI on Windows, `0600` off Windows), writes atomically with `overwrite: true`, recovers gracefully if the key file cannot be decrypted (moves aside to `.unreadable-*` and logs a warning without any key material), and never logs or echoes the key.
  - Added authenticated endpoints under `/api/v1/local/settings/ai` (only in `Local` mode, wired in `Program.cs`):
    - `GET /api/v1/local/settings/ai` → `{ configured, dailyRequestQuota }` (never returns the key)
    - `PUT /api/v1/local/settings/ai` → validates and saves protected key (or removes when null/empty)
    - `POST /api/v1/local/settings/ai/test` → tests candidate or stored key via `IGeminiKeyTester`
- **Desktop Settings → AI (`src/desktop/`):**
  - Added `IGeminiKeyClient`, `GeminiKeyStatus`, `GeminiKeyTestState`, `GeminiKeyTestResult` in `Jmac.Desktop.Core/Ai/Ai.cs`.
  - Added `ILocalAiSettingsApi` and `LocalAiSettingsClient` in `Jmac.Desktop.Infrastructure/Ai/LocalAiSettingsClient.cs` (404 → `Available: false`, registered with `AccessTokenHandler` + resilience).
  - Updated `SettingsViewModel` and `SettingsPage.xaml` with password input (`IsPassword="True"`), Save / Test / Remove commands, status feedback, and PL/EN translations (`Strings.resx`, `Strings.pl.resx`).
- **Web app Settings (`apps/web/`):**
  - Added `apps/web/src/features/settings/localAiApi.ts`, `SettingsPage.tsx`, and `SettingsPage.test.tsx`.
  - Wired `/settings` route in `router.tsx`, navigation link in `AppLayout.tsx`, and PL/EN translations in `i18n/en.ts` and `i18n/pl.ts`. Handles 404 gracefully on non-local deployments.

### Tests
- `tests/Jmac.Api.IntegrationTests/LocalAiSettingsTests.cs` (6 tests):
  1. `Endpoints_require_authentication` (401 on anonymous GET/PUT/test).
  2. `Without_key_ai_answers_not_configured_and_uses_high_local_daily_quota` (`configured: false`, quota `1000`, `503 ai_not_configured`, `/ai/usage` features).
  3. `Key_never_appears_in_logs_or_responses_and_is_not_stored_in_clear_text` (captures all `ILoggerProvider` trace+ lines across PUT/GET/test/extract/remove, asserts key never appears in any log line, any HTTP response body, or on-disk file bytes).
  4. `Changing_key_updates_wiremock_calls_without_restart_and_survives_restart` (key1 → WireMock `x-goog-api-key == key1`, key2 on same host → `x-goog-api-key == key2`, restart host → `configured: true` & `key2` still sent, remove → `503 ai_not_configured`).
  5. `Test_endpoint_reports_not_configured_ok_and_invalid_key`.
  6. `Unreadable_gemini_key_file_is_moved_aside_without_breaking_startup`.
- `tests/Jmac.Desktop.Core.Tests/GeminiKeySettingsTests.cs` (2 tests): load, save (clears input), test, remove, and non-local 404 hiding.
- `apps/web/src/features/settings/SettingsPage.test.tsx` (2 tests): status, save, test (`ok` / `invalid_key`), remove, and non-local 404 message.

### Sabotage proofs
1. **Hot key reload** (`src/backend/Jmac.Modules.Ai/Providers/AiChatClients.cs:105` — skipped `_geminiKey == currentKey` comparison): `LocalAiSettingsTests.Changing_key_updates_wiremock_calls_without_restart_and_survives_restart` failed at `LocalAiSettingsTests.cs:194` (`Expected: "gemini-key-second-version-222", Actual: "gemini-key-first-version-111"`). Restored → passed.
2. **Data Protection storage** (`src/backend/Jmac.Api/Local/LocalAiSettings.cs:99` — wrote raw UTF-8 bytes instead of `_protector.Protect(...)`): `LocalAiSettingsTests.Key_never_appears_in_logs_or_responses_and_is_not_stored_in_clear_text` failed at `LocalAiSettingsTests.cs:161` (`Assert.DoesNotContain() Failure: Sub-string found`). Restored → passed.

### Local checks
- `dotnet format --verify-no-changes` ✔ · `dotnet format src/desktop/Jmac.Desktop.slnx --verify-no-changes` ✔
- `dotnet build -c Release` ✔ (0 warnings, 0 errors) · `dotnet build src/desktop/Jmac.Desktop.slnx -c Release` ✔ (0 warnings, 0 errors)
- `pnpm turbo run build test lint` ✔ 15/15 (including 110/110 web tests)
- `dotnet test -c Release --no-build`:
  - `Jmac.Api.IntegrationTests` ✔ (242 passed, 0 failed, 1 skipped live Gemini eval)
  - `Jmac.Desktop.Core.Tests` ✔ (246/246)
  - `Jmac.Desktop.Infrastructure.IntegrationTests` ✔ (143 passed, 0 failed, 1 skipped live Claude Code)
  - `Jmac.Mcp.IntegrationTests` ✔ (94 passed, 0 failed, 1 skipped Windows symlinks)
  - `Jmac.ArchitectureTests` ✔ (10/10)
  - `Jmac.SharedKernel.Tests` ✔ (63/63)
  - `Jmac.PdfRenderer.IntegrationTests` not run in this shell (Playwright Chromium not visible in this environment; PDF renderer untouched by this task).

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (claude)

Read: task, log, `git diff main...HEAD` (ebac25b) — backend in full, desktop and web by their tests. Scope met: the key is stored with Data Protection (`server/gemini-api.key`), never returned or logged (the log-capture test covers PUT/GET/test/extract/remove and the bytes on disk), an unreadable key file is moved aside, the Gemini client picks a new key up without a restart (WireMock sees the new header), `ai_not_configured` without a key, the per-user quota as a setting (1000 in `Local`), desktop and web settings with EN/PL texts. No important findings.

1. [nit] AiChatClients.cs (`Gemini()`): when the key changes, the previous `Client` and its `HttpClient` are disposed at once; a request already running with them fails (ObjectDisposedException → 500). Rare in a one-user app (change the key while an extraction runs); disposing the old client later (or not at all, letting it be collected) would avoid it.
2. [nit] `POST /local/settings/ai/test` calls Gemini with no rate limit and outside the quota gate, so repeated clicks spend the free tier's daily requests; reuse the AI rate-limit policy (10/min) on it.
3. [nit] "Remove" sets `_explicitlyCleared` only in memory: after a restart a key from configuration (`Ai:Gemini:ApiKey`, user-secrets in development) comes back. Not an issue in the local edition (no configured key); worth a comment.
4. [nit] The web app shows the Settings link in the cloud build too, where the page only says it is not available; hide the link when `/local/settings/ai` answers 404 (or in non-local builds).
5. Merge note: the branch starts before LE-08 was merged — expect small conflicts in `Program.cs` and `appsettings.Local.json` (LE-18 adds `PdfRenderer` there as well); keep all sections. These endpoints require a token, so LE-08's anonymous-endpoint test is unaffected.

Checks (C:\dev\jmac-wt\LE-19 at ebac25b): `dotnet format --verify-no-changes` ✔ (main and desktop) · `dotnet build -c Release` ✔ and the desktop solution ✔ (0 warnings) · `dotnet test -c Release --max-parallel-test-modules 3` ✔ 821 total, 818 passed, 0 failed, 3 skipped · `pnpm turbo run build test lint` ✔ 15/15.
Sabotage repeated: the quota override ignored in `AiRunner` → `Without_key_ai_answers_not_configured_and_uses_high_local_daily_quota` failed (Expected 1000, Actual 60); restored, rebuilt clean, worktree clean.

Status → done.
