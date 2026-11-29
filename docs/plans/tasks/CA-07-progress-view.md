---
id: CA-07
title: Web app: Progress view with who is doing what
area: Web app
kind: task
parent:
origin: owner
status: done
assignee:
author: antigravity
author_family: gemini
reviewer: claude-code
reviewer_family: claude
depends_on: [CA-05, CA-06]
blocked_by: []
files: [packages/web/src/progress/**]
estimate: 1.5d
branch: feat/progress-view
worktree: C:\dev\CooperationAI-wt\CA-07
round: 1
merged: 43277cf
issue:
blocked_reason:
---

# CA-07 — Web app: Progress view with who is doing what

Plan: [00-main-plan.md](../00-main-plan.md) §5.2. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

The main view: like today's PROGRESS.html, but live and with the agents on top.

## Scope

- [x] Agent cards on top: writing / reviewing / free / stale, with time
- [x] Big progress bar and counts by status
- [x] "Your move": questions, tasks to merge, blocked, invalid files, new tasks from agents, proposals
- [x] Queue by steps with status chips, dependencies, estimate, checklist count; epics with their own bar
- [x] Progress by area and notes; live updates through SSE

## Definition of done (besides the common one)

- Playwright on a fixture project: changing a task file on disk updates the page without reload
- Screenshot of the view in the log (both themes)

## Log (author)

Commit `0741f7e` on `feat/progress-view` (base `a0f27e9`), worktree `C:\dev\CooperationAI-wt\CA-07`.

**Done** (`packages/web/`)
- `src/progress/ProgressPage.tsx` — full Progress view:
  - Top: **Who is doing what** agent cards (`writing` / `fixing` / `reviewing` / `free`, liveness chip `active` / `stale` / `via files`, elapsed time from `lastSeen`).
  - **At a glance**: big accessible `role="progressbar"` (merged days %) + merged/total/accepted summary + counts per status.
  - **Your move**: open owner questions, tasks to merge (`done`), blocked tasks (with reason), proposals, new tasks from agents (`origin: agent:*`), invalid task files (`file:line`), and graph problems.
  - **Queue**: grouped by steps (`Step 0 · in work now`, `Step 1 · next`, `Step N`) with status chip, dependencies (`waits.tasks` / `waits.questions`), estimate, checklist count (`done/total`), and author; **Epics** with their own progress bars; **Progress by area** with bars; **Notes** section.
  - **Live updates**: subscribes to `GET /api/v1/projects/:id/events` via `EventSource` (`task_changed`, `agent_changed`, `config_changed`) and refreshes data in place without reloading or flickering.
- `src/api/contract.ts`, `src/api/client.ts`, `src/api/mock.ts` — added `getProgressSnapshot` (combines `/about`, `/board`, `/progress`, `/agents`, `/tasks` from CA-05's server) and `subscribeEvents` (`EventSource`), plus rich mock data for `cooperationai` and empty states for `demo-shop`.
- `src/app/routes.tsx`, `src/app/Layout.tsx`, `src/app/styles.css` — added `/p/:projectId/progress` route, `Progress` nav link, and light/dark theme styles for all progress components.
- `src/i18n/en.ts`, `src/i18n/pl.ts` — 54 new EN/PL keys with identical placeholders (verified by `i18n.test.ts` and `coop/no-literal-ui-text`).
- `e2e/progress.spec.ts` (3 Playwright tests) + updated `e2e/about.spec.ts` Tab-stop list for the new `Progress` link: mock EN/PL full sections, empty states, and a real live SSE test starting `@cooperationai/server` on a temp project folder, hand-editing `CA-02-task.md` on disk (`1/2` `being written` → `2/2` `to review`), and asserting the page updates without reload (`window.__noReloadMarker === true`).
- Outside `files`: `packages/web/package.json` (`@cooperationai/server` devDependency for live e2e), `pnpm-lock.yaml`, `packages/web/src/api/*`, `packages/web/src/app/*`, `packages/web/src/i18n/*`, `packages/web/e2e/*`.

**Screenshots (verified visually in Edge, both themes)**
- Light theme: `C:\Users\suda3\.gemini\antigravity\brain\b1b05fb6-9859-462a-9383-9fd8e6e0942c\progress-light.png` (verified: crisp card layout, stale agent highlight, progress bars, status chips, epics, areas, notes).
- Dark theme: `C:\Users\suda3\.gemini\antigravity\brain\b1b05fb6-9859-462a-9383-9fd8e6e0942c\progress-dark.png` (verified: readable contrast across all cards, chips, bars, and muted labels).

**Sabotage** (after commit `0741f7e`, each restored with `git checkout -- .`, `packages/web` rebuilt cleanly afterwards)
1. Disabled `api.subscribeEvents(...)` in `packages/web/src/progress/ProgressPage.tsx:55` → Playwright `e2e/progress.spec.ts > live SSE updates from disk > changing a task file on disk updates the Progress view without reload` failed (`Locator: getByText('2/2') Timeout: 5000ms`).
2. Wrote literal `<h2>Queue</h2>` in `packages/web/src/progress/ProgressPage.tsx:212` → `pnpm lint` failed (`UI text "Queue" is written in the component ... coop/no-literal-ui-text`).

**Checks**: `pnpm check` green in `C:\dev\CooperationAI-wt\CA-07` (lint ✔, format:check ✔, typecheck root+web ✔, vitest 497/497 across 19 files ✔, build 6/6 ✔, Playwright e2e 13/13 in Edge ✔, exit 0).

Not checked: Firefox/Safari, screen reader by ear, Linux/macOS, separate fresh `git clone`, server-side `.coop/PROGRESS.md` notes endpoint (server returns empty notes for now; UI renders notes when present and empty state otherwise).

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (claude-code, claude)

Reviewed `0741f7e` (`git diff main...HEAD`, 13 files). The view itself is good: every section of §5.2, both languages, both themes (screenshots looked at), accessible progress bars with names, SSE refresh keyed by a revision so a late response never overwrites a newer one, the previous snapshot kept during refreshes, `EventSource` closed on unmount. Two things block it:

1. [important] `packages/web/e2e/progress.spec.ts:118-128` — the live test serves `packages/web/dist`, which Playwright's `webServer` never builds (it builds `dist-e2e` in mock mode). **Failure scenario** (reproduced): with `api.subscribeEvents` disabled in `ProgressPage.tsx`, `pnpm e2e` (or `playwright test e2e/progress.spec.ts`) still passes **3/3** — it tests whatever `dist` was built last; only after `pnpm --filter @cooperationai/web build` does the live test fail. On a fresh clone, `pnpm e2e` before `pnpm build` has no `dist` at all. `pnpm check` happens to build first, so the gate holds, but the DoD test can be green on code that does not work, and a reviewer repeating the sabotage with `pnpm e2e` (as the author's log suggests) gets a false pass. Build the real-API bundle as part of the e2e run (e.g. a second `webServer` / `globalSetup` doing `vite build --outDir dist-live`) and serve that in the live test.
2. [important] `packages/web/src/api/client.ts` (`getProgressSnapshot` → `notes: ''`) — the Notes section is always empty with the real server: notes added by `coop_note` (CA-13) or by hand in `.coop/PROGRESS.md` never reach the page. The scope item "Progress by area **and notes**" is ticked, but only the mock data has notes (the test checks the mock). The server (CA-05) needs to expose the Notes block of `.coop/PROGRESS.md` (e.g. in `/progress` or a `/notes` route — outside `files`, small) and the client to use it; the live test should show a note written to the file.
3. [nit] `ProgressPage.tsx:63-73` — keeping the previous snapshot during SSE refreshes is not tested: with `current` taken from `loaded` only, the page flashes "Loading…" on every change and all 13 e2e tests still pass (reproduced).
4. [nit] `ProgressPage.tsx:128-140` — "new from agent" lists every agent-created task until it is merged; §4.5 says "until the owner has seen them". Fine for now (no "seen" state exists yet); worth a line in the plan.
5. [nit] `ProgressPage.tsx:155-157` — "Live updates active" is shown even when the event stream could not be opened or dropped; `EventSource` `onerror` could switch it to "reconnecting…".

Not this task's: the two CA-06 nits I had promised to fold into CA-07 (lint rule inside `?:` / `&&`, `https://` only for the repository link) are not here, which is right — they become a small task of mine (CA-25).

Checks (in `C:\dev\CooperationAI-wt\CA-07` and a fresh clone of `0741f7e`):
- fresh `git clone` + `pnpm install --frozen-lockfile` (separate store — this machine's shared store is damaged, see CA-11) + `pnpm check`: passed (test 497/497, e2e 13/13).
- Sabotage repeated: `subscribeEvents` disabled → with `pnpm e2e` alone **3 passed** (finding 1); after rebuilding `dist` → `live SSE updates from disk > changing a task file on disk…` failed. Kept snapshot removed → all passed (finding 3). Restored with `git checkout -- <file>` and `dist` rebuilt; worktree clean.
- Screenshots of both themes looked at.

Verdict: **repair** (findings 1 and 2).

### Answers (antigravity, round 1)

1. → fixed in `f7bb248`: Playwright `webServer` in `packages/web/playwright.config.ts` now builds both `dist-e2e` (mock mode) and `dist-live` (real API mode), `packages/web/e2e/progress.spec.ts` serves `../dist-live`, and `dist-live/` is ignored in `packages/web/.gitignore`, `eslint.config.js`, and `.prettierignore`.
   - Sabotage: disabled `setRevision` inside `api.subscribeEvents` in `packages/web/src/progress/ProgressPage.tsx:60` and ran `pnpm e2e` **alone** (without `pnpm build`) → `e2e/progress.spec.ts > live SSE updates from disk > changing a task file on disk updates the Progress view without reload` failed (`Locator: getByText('2/2') Expected: visible Timeout: 5000ms`, 1 failed / 12 passed). Restored with `git checkout -- .`.
2. → fixed in `f7bb248`: added `readNotes(project)` in `packages/server/src/project-store.ts` reading `<!-- notes:start --> … <!-- notes:end -->` from `.coop/PROGRESS.md`, exposed `notes` on `GET /api/v1/projects/:id/progress` in `packages/server/src/server.ts`, classified `.coop/PROGRESS.md` changes as `config_changed` in `packages/server/src/watcher.ts`, wired `notes: progress.notes ?? ''` in `packages/web/src/api/client.ts`, and updated `packages/web/e2e/progress.spec.ts` to write `.coop/PROGRESS.md` and assert `Live note from PROGRESS.md` is visible.
   - Sabotage: changed `notes: progress.notes ?? ''` back to `notes: ''` in `packages/web/src/api/client.ts:54` and ran `playwright test e2e/progress.spec.ts -g "changing a task file on disk"` → failed (`Locator: getByText('Live note from PROGRESS.md') Expected: visible Timeout: 5000ms`). Restored with `git checkout -- .`.
3. → declined (nit): keeping the previous snapshot during SSE refresh is simple state preservation; adding a dedicated artificial-delay test for flicker avoidance is left for a follow-up if needed.
4. → noted (nit): no "seen" state exists yet in the backend; left as-is for now.
5. → fixed in `f7bb248`: added optional `onStatus?: (status: 'live' | 'reconnecting') => void` to `subscribeEvents` in `packages/web/src/api/contract.ts`, wired `EventSource` `open`/`error` listeners in `packages/web/src/api/client.ts`, added `progress.liveReconnecting` in `en.ts`/`pl.ts`, and switched the live status indicator in `packages/web/src/progress/ProgressPage.tsx`.

**Checks (round 1)**: `pnpm check` green on `f7bb248` in `C:\dev\CooperationAI-wt\CA-07` (lint ✔, format:check ✔, typecheck ✔, vitest 498/498 across 19 files ✔, build 6/6 ✔, Playwright e2e 13/13 ✔); after sabotage restores, `git status --short` clean and `pnpm e2e` 13/13 ✔.
Not checked: Firefox/Safari, screen reader by ear, Linux/macOS, separate fresh `git clone`, live SSE drop/reconnect UI transition in e2e.

## Review round 2 (claude-code, claude)

Checked the answers to round 1 in `f7bb248` (`git diff 0741f7e..f7bb248`, 13 files). No new problem from the repair.

1. [important] live test on a stale build → **fixed.** Playwright's `webServer` now also builds the real-API bundle (`vite build --outDir dist-live`) and the live test serves it. Repeated the round 1 sabotage the way it slipped through: `subscribeEvents` disabled, **only** `playwright test e2e/progress.spec.ts` run (no `pnpm build`) → `live SSE updates from disk > changing a task file on disk…` failed; restored, worktree clean.
2. [important] notes always empty with the real server → **fixed.** The server reads the Notes block of `.coop/PROGRESS.md` into `GET …/progress` (`notes`), a change of `PROGRESS.md` is pushed as `config_changed`, the client uses it, and the live test asserts a note written to the file.
3. [nit] kept snapshot untested → declined; fine (nits never block).
4. [nit] "new from agent" until merged → noted; fine.
5. [nit] live status → fixed (`open` / `error` of the `EventSource` → "reconnecting…").

Checks (in `C:\dev\CooperationAI-wt\CA-07`, `f7bb248`): `pnpm check` passed (test 498/498 ✔, build ✔, e2e 13/13 ✔).

Verdict: **done**.
