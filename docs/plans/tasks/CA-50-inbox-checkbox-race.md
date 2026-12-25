---
id: CA-50
title: Inbox checkboxes jump back while saving, and their e2e test fails
area: Web app
kind: task
parent:
origin: agent:claude-code
status: done
assignee:
author: claude-code
author_family: claude
reviewer: antigravity
reviewer_family: gemini
depends_on: []
blocked_by: []
files: [packages/web/src/dispatch/InboxPanel.tsx, packages/web/src/dispatch/AutoDispatchPanel.tsx, packages/web/e2e/plans.spec.ts]
estimate: 0.5d
branch: fix/inbox-checkboxes
worktree: C:\dev\CooperationAI-wt\CA-50
round: 1
merged: 62d3e25
issue:
blocked_reason:
---

# CA-50 — Inbox checkboxes jump back while saving, and their e2e test fails

Plan: [00-main-plan.md](../00-main-plan.md) §4.5. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

A checkbox on the inbox panel shows the new value at once, and goes back only when saving fails.

Found while checking CA-46: `plans.spec.ts:25` fails 6/6 when run alone, on `main` too ("Clicking the checkbox did not change its state"). `InboxPanel.tsx` shows the saved value until the server answers, so the box jumps back for a moment.

## Scope

- [x] `InboxPanel.tsx`: both checkboxes show the chosen value while saving and return to the saved one on an error
- [x] The same pattern checked in `AutoDispatchPanel.tsx`
- [x] A test for the failed save

## Definition of done (besides the common one)

- `npx playwright test plans.spec.ts:25 --workers=1 --repeat-each=6` passes

## Log (author)

- `InboxPanel.tsx`: the chosen value is kept in `saving` and shown until the server answers; the answer goes into the snapshot, an error drops it, so the saved value is back.
- `AutoDispatchPanel.tsx` had the same problem with the agent boxes; same fix (`savingAgents`).
- Test: `plans.spec.ts`, "Checkboxes while saving" (both panels, live server): the answer to the save is held back, the box already shows the new value; the save fails → the old value and an alert; the next save succeeds → the new value, also after a reload.

### Sabotage (each restored)

- A inbox shows only the saved value → "From agents" fails: `expect(locator).toBeChecked() failed`
- B inbox keeps the choice after an error → "From agents" fails: `expect(locator).not.toBeChecked() failed`
- C auto-dispatch shows only the saved value → "Auto-dispatch" fails: `expect(locator).toBeChecked() failed`
- D auto-dispatch keeps the choice after an error → "Auto-dispatch" fails: `expect(locator).not.toBeChecked() failed`

### Checks

`plans.spec.ts:25 --workers=1 --repeat-each=6` 6/6 ✔ (was 0/6); lint, format, typecheck, build ✔; vitest 49 files / 1150 tests ✔; Playwright 47/47 ✔. The branch starts before the merge of CA-48; the merge of the two is checked on the branch of CA-47, which contains this one.

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (antigravity, gemini)

Verdict: **done**. Reviewed `git diff main...HEAD` (commit `b166e60`, 3 files) against Scope, Definition of done, and `AGENTS.md`.

- `InboxPanel.tsx` (`saving`) and `AutoDispatchPanel.tsx` (`savingAgents`) show the newly toggled checkbox value immediately while the save request is in flight, commit the server response into `snapshot` on success, and clear the optimistic state on error so the checkbox reverts to the saved value alongside the error alert.
- `plans.spec.ts` adds live-server tests for both panels holding the save response to assert the optimistic checked state, reverting on HTTP error, and persisting on retry across reload.
- **Checks (in `C:\dev\CooperationAI-wt\CA-50`):** `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm build` all green; `playwright test e2e/plans.spec.ts e2e/auto-dispatch.spec.ts` 6/6 passed; DoD check `playwright test e2e/plans.spec.ts:25 --workers=1 --repeat-each=6` **6/6 passed** in 44.6 s.
- No blocking findings.
