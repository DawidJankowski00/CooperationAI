---
id: CA-35
title: Notifications: toast wired to the server, config and quiet hours
area: Phase 2 — automation
kind: task
parent:
origin: agent:antigravity-claude
status: todo
assignee:
author:
author_family:
reviewer:
reviewer_family:
depends_on: [CA-33]
blocked_by: []
files: [packages/server/src/server.ts, packages/server/src/notify/**, packages/core/src/config/**]
estimate: 1d
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# CA-35 — Notifications: toast wired to the server, config and quiet hours

Plan: [00-main-plan.md](../00-main-plan.md) §13. Common definition of done: [README](README.md#common-definition-of-done-every-task). Split from CA-33, which delivered the tested core (`collectAttention`, `Notifier`, `sendWindowsToast`, `inQuietHours`) but did not touch `server.ts` or the config schema.

## Goal

While `coop serve` runs on Windows, the owner gets a toast when something waits for them (open question, task to merge, blocked or proposed task, stale agent), never during quiet hours, and can configure it.

## Scope

- [ ] `.coop/config.json` gets `notifications: { toast: boolean (default false), quietHours: { start, end } | null }`, validated in the schema (a bad time is a config error, not silence)
- [ ] The server builds a `Notifier` per connected project from the config and calls it after every project change and on a timer, so a claim that turns stale is noticed without a file change
- [ ] Toasts only on Windows and only when `notifications.toast` is on; failures never crash the server
- [ ] Items that already wait when the server starts are announced once per start, not again after every change (no toast storm)
- [ ] Settings page: toggle and quiet hours fields, PL and EN texts, accessible names (only if the Settings page exists by then; otherwise the config alone)
- [ ] Server test with a fake runner: change a task file → one toast; quiet hours → none until they end

## Definition of done (besides the common one)

- Checked by the owner on Windows: a real toast appears; result in the log
- Sabotage: toast without the config switch, and quiet hours ignored → tests fail

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->