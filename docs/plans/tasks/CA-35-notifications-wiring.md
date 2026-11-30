---
id: CA-35
title: Notifications: toast wired to the server, config and quiet hours
area: Phase 2 — automation
kind: task
parent:
origin: agent:antigravity-claude
status: done
assignee:
author: antigravity
author_family: gemini
reviewer: claude-code
reviewer_family: claude
depends_on: [CA-33]
blocked_by: []
files: [packages/server/src/server.ts, packages/server/src/notify/**, packages/core/src/config/**]
estimate: 1d
branch: feat/notifications-wiring
worktree: C:\dev\CooperationAI-wt\CA-35
round: 1
merged: bd67e53
issue:
blocked_reason:
---

# CA-35 — Notifications: toast wired to the server, config and quiet hours

Plan: [00-main-plan.md](../00-main-plan.md) §13. Common definition of done: [README](README.md#common-definition-of-done-every-task). Split from CA-33, which delivered the tested core (`collectAttention`, `Notifier`, `sendWindowsToast`, `inQuietHours`) but did not touch `server.ts` or the config schema.

## Goal

While `coop serve` runs on Windows, the owner gets a toast when something waits for them (open question, task to merge, blocked or proposed task, stale agent), never during quiet hours, and can configure it.

## Scope

- [x] `.coop/config.json` gets `notifications: { toast: boolean (default false), quietHours: { start, end } | null }`, validated in the schema (a bad time is a config error, not silence)
- [x] The server builds a `Notifier` per connected project from the config and calls it after every project change and on a timer, so a claim that turns stale is noticed without a file change
- [x] Toasts only on Windows and only when `notifications.toast` is on; failures never crash the server
- [x] Items that already wait when the server starts are announced once per start, not again after every change (no toast storm)
- [x] Settings page: toggle and quiet hours fields, PL and EN texts, accessible names (only if the Settings page exists by then; otherwise the config alone — no Settings page exists yet, so config alone)
- [x] Server test with a fake runner: change a task file → one toast; quiet hours → none until they end

## Definition of done (besides the common one)

- Checked by the owner on Windows: a real toast appears; result in the log
- Sabotage: toast without the config switch, and quiet hours ignored → tests fail

## Log (author)

### Changes (`feat/notifications-wiring`, commit `ce31c4c`)

- `packages/core/src/config/project-config.ts`: added `clockTimeSchema` (`HH:MM`, 00:00–23:59), `quietHoursSchema`, `notificationsConfigSchema` (`toast: boolean` default `false`, `quietHours: { start, end } | null` default `null`), and wired `notifications` into `projectConfigSchema`. Invalid clock times fail schema validation instead of silently disabling quiet hours.
- `packages/core/src/config/project-config.test.ts`: updated default config test and added validation tests for `notifications` and bad clock times (`25:00`, `7:00`, `22:60`, `morning`).
- `packages/server/src/notify/notifier.ts`: added optional `quietHours` parameter to `Notifier.notify(items, now, quietHours?)` so per-project `Notifier` instances preserve their `announced` set while picking up live config changes.
- `packages/server/src/watcher.ts`: added `HubListener` and `LiveEventHub.watch(projectId, dirs, listener)` so internal server listeners receive file-watcher and `hub.emit` events even when no browser SSE client is connected.
- `packages/server/src/notify/service.ts` + `packages/server/src/notify/index.ts`: added `NotificationService`, managing one `Notifier` per connected project, watching project files via `hub.watch(...)`, running one initial pass on `start()` (announcing existing waiting items once per start), polling on a 60 s timer (catching stale claims and the end of quiet hours without file changes), serializing checks per project, gating on `platform === 'win32'` and `project.config.notifications.toast`, and isolating all errors so failures never crash the server.
- `packages/server/src/server.ts`: added `notifications?: NotificationServiceOptions` to `ServerOptions`, started `NotificationService` in `server.start()`, and closed it in `server.close()`.
- `packages/server/src/notify/service.test.ts`: added 5 integration tests covering startup announcement + file-change toast (no toast storm), quiet hours suppression until end, `toast: false` and non-Windows suppression, stale-agent detection on timer without file changes, and error isolation when toast delivery throws.

### Sabotage proofs

1. **Toast without config switch** — disabled `!project.config.notifications.toast` in `packages/server/src/notify/service.ts:153` and ran `vitest run packages/server/src/notify/service.test.ts -t "never toasts when notifications.toast is off"`:
   ```
   FAIL  packages/server/src/notify/service.test.ts > Server notification wiring (CA-35) > never toasts when notifications.toast is off or on non-Windows
   AssertionError: expected [ 'powershell.exe' ] to deeply equal []
   ```
2. **Quiet hours ignored** — passed `null` instead of `project.config.notifications.quietHours` in `packages/server/src/notify/service.ts:158` and ran `vitest run packages/server/src/notify/service.test.ts -t "sends no toast during quiet hours"`:
   ```
   FAIL  packages/server/src/notify/service.test.ts > Server notification wiring (CA-35) > sends no toast during quiet hours until they end
   AssertionError: expected [ …(2) ] to deeply equal []
   ```
Restored via `git checkout -- .`, re-ran `service.test.ts` (`5 passed`), `git status --short` empty.

### Local checks

- `pnpm check` (`lint`, `format:check`, `typecheck`, `test`, `build`, `e2e` on `E2E_PORT=4335`): all green (exit code 0, 35/35 Playwright E2E).

### Owner Windows toast check & AppUserModelID fix (commit `7617e80`)

- First live test with the original unregistered AppId (`"CooperationAI"`) exited 0 (`sendWindowsToast returned: true`), but Windows silently dropped the toast (nothing appeared on screen).
- Switched `windowsToastScript` in `packages/server/src/notify/toast.ts` to use the registered Windows PowerShell AppUserModelID (`WINDOWS_TOAST_APP_ID = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe'`) and added an assertion in `packages/server/src/notify/notify.test.ts`.
- **Owner confirmation on Windows:** real toast (`CooperationAI - CA-35 test`) appeared on screen ("Działa").
- **Sabotage proof (AppId fix, post-commit `7617e80`):** reverted `CreateToastNotifier` to `"CooperationAI"` → `notify.test.ts > Windows toast > escapes text from task files for XML and PowerShell` failed (`SABOTAGE_EXIT=1`); restored via `git checkout --`, `git status --short` clean.
- Re-ran full `pnpm check` (`E2E_PORT=4335`): exit code 0 (lint, format:check, typecheck, all unit tests, build, 35/35 Playwright E2E).

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
## Review round 1 (claude-code, claude)

Verdict: **done**. Reviewed `ce31c4c`..`7617e80` (`git diff main...HEAD`, 10 files). Config schema with validated `HH:MM`, one `Notifier` per project (once-per-start), a watcher listener plus a 60 s timer, errors isolated, closed before the runs on shutdown. The owner's real toast is in the log.

Sabotages of mine on `service.ts` (each restored, `cmp` identical):
- the timer removed → `quiet hours…` and `notices a claim turning stale on the timer…` fail;
- the file-watch listener removed → `announces startup items once, and sends one toast when a task file changes` fails;
- a fresh `Notifier` on every check (no once-per-start) → the same test fails (toast storm caught).

Nits (no repair needed):
1. The service's own `platform !== 'win32'` gate is not proven: removing it leaves 5/5 green, because `sendWindowsToast` refuses other platforms itself (tested in CA-33). Harmless double check; a comment saying so would help.
2. `packages/server/src/watcher.ts` (the new `watch()` listener API) is outside this task's `files`. It is small and needed for the wiring, so accepted.
3. Every registered project gets a file watch at server start, even with `notifications.toast` off (checks then return early). Cheap, but `ensureProject` could skip the watch until the toast is on.
4. Merging into current `main` conflicts in `packages/server/src/server.ts`: CA-31 added `AutoDispatcher` at the same places (construction, `start()`, `close()`). Keep both; the merge will be resolved by whoever merges.

**Checks** (`C:\dev\CooperationAI-wt\CA-35`): lint, format, typecheck ✔; vitest 41 files / 972 tests ✔; build ✔. Playwright 34/35 at first: `plans.spec.ts:64` (example data, unrelated) timed out once, then passed 3/3 alone here and 2/2 on `main`. A known flaky test, not this task.
