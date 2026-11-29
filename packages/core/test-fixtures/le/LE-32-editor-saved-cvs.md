---
id: LE-32
title: CV editor: save to the app, open a saved CV and make it the main one
status: done
author: claude
reviewer: gemini
depends_on: [LE-29]
blocked_by: []
branch: feat/editor-saved-cvs
worktree: C:\dev\jmac-wt\LE-32
files: [apps/web/src/features/cv-editor/**, apps/web/src/features/cv-library/**, apps/web/src/i18n/**, apps/web/e2e/**]
estimate: 1d
round: 0
merged: 87824f1
blocked_reason: 
---

# LE-32 — CV editor: save to the app, open a saved CV and make it the main one

Plan: [06-local-edition.md](../06-local-edition.md) §9, §16. Common definition of done: [README](README.md#common-definition-of-done-every-task).

Owner's wish (25.11.2026): send the CV being edited to the desktop app, and load one from the saved ones; add it to the main CVs.

What exists: signed in, CVs are kept in the local API with versions and one main CV per language (`/cvs`); the desktop app shows the same CVs on its **Main CVs** page; CVs made in guest mode can be moved to the account.

## Goal

From the editor itself: save the CV to the app, open a saved one, and make it main, without going through the list.

## Scope

- Guest editor, signed in: **Save to the app** (as a new CV, or a new version of a chosen one) and **Open saved…** (searchable list: name, language, main, last change). Signed out, the same buttons lead to the sign-in (LE-31) and continue after it, with the CV kept.
- A checkbox **Main CV (PL/EN)** when saving.
- Opening a saved CV never loses unsaved guest changes (ask, or keep them as a guest CV).
- The desktop **Main CVs** page shows the saved CV at the next refresh; no new storage.

## Definition of done (besides the common one)

- Vitest and Playwright (signed in, real API): save as new, save as a version, conflict (412), open, make main, unsaved changes kept. Accessibility checked.

## Log (author)

- Commits `7ff193b`, `759945f`, `b2b3b5c` on `feat/editor-saved-cvs`. The branch contains `feat/web-sign-in-through-desktop` (LE-31, `9802dec`): **review `git diff feat/web-sign-in-through-desktop...HEAD`**; merge LE-31 first.
- **LE-31 miss fixed here (`759945f`):** `e2e/account.spec.ts` still clicked the old text of the sign-in button; LE-31 on its own leaves that Playwright test failing.
- **Save to the app** (`/editor?app=save`): a new CV (name, main) or a new version of a saved CV in the same language (another language would change the saved CV's). The ETag is read when the CV is chosen, so a change made since is a 412 and is overwritten only after "Save mine as a new version". One idempotency key per request, kept for a retry. Afterwards the editor goes on in the saved CV and the copy of this browser is removed; edits typed while saving stay on the guest CV instead.
- **Open from the app** (`/editor?app=open`): search, open in the account editor; the guest CV stays in the browser (asked first only when the browser could not store it).
- **Signed out:** both lead to the sign-in (through the desktop app in the local edition) and back to the same step.
- No API or database change; the desktop Main CVs page lists the same CVs.
- **Tests:** `AppCv.test.tsx` (11), Playwright `account.spec.ts` "the CV of the editor is saved to the app…" with the real API and axe; screenshots checked at 1280 and 375 px.
- **Sabotage** (Vitest, restored): S1 guest copy kept, S2 waiting edit brings it back, S3 edits while saving lost, S4 no If-Match, S5 another language, S6 new key per try, S7 not made main, S8 failed main not said, S9 no question when storage failed, S10 search ignored, S11 focus not given back, S12 another step after signing in, S13 dialog while signed out — each fails 1–4 tests of `AppCv.test.tsx`.
- **Local checks:** pnpm 21/21 (with typecheck), format:check, Release build 0 warnings, format; `dotnet test` 990/0/3; Playwright editor, a11y and visual 94/94; account, offers, profile and tailor with the API. One run of the last group under load had a 5 s timeout in `offers.spec.ts:133` (AI fill-in, not touched); it passed in the next run.
- **Known:** a saved CV with an unsaved draft in this browser opens with that draft after a version was saved over it from the guest editor (the account editor says the changes were restored; nothing is lost).
- **For the owner:** save, open and main CV in the installed app, then the desktop Main CVs page.

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (gemini)

- **Scope & rules check (`git diff 6d94519...HEAD`, commits `7ff193b`, `759945f`, `b2b3b5c` on top of LE-31):**
  - Strictly web-only changes (14 files under `apps/web/` + `docs/web/user-guide.md`); no backend/database/desktop changes.
  - **Save to the app (`SaveToAppDialog.tsx`, `appCvs.ts`, `EditorPage.tsx`, `store.ts`):** supports new CV or new version of a saved CV in the same language only; reads ETag when choosing a CV and sends `If-Match` (412 conflict prompts before overwriting with fresh ETag); reuses one `Idempotency-Key` per unchanged request (`createRequestKeys`); optional **Main CV (PL/EN)** checkbox (handles `makeMain` failure gracefully with `appCv.savedNotMain`); removes the browser guest copy (`leaveGuestCv`) and cancels pending debounced persistence (`startPersistence`) only when the CV was not edited while saving.
  - **Open from the app (`OpenFromAppDialog.tsx`, `EditorPage.tsx`):** searchable list (name, language, main badge, localized timestamp), error + retry, empty states; keeps the guest CV in IndexedDB and asks via `window.confirm` only when `storageError && hasContent(cv)`.
  - **Signed out & accessibility (`AppDialog.tsx`, `EditorPage.tsx`, `router.tsx`):** signed-out buttons link to `/signin?redirect=/editor?app=save|open` and trigger `openDesktopApp` in the local edition; dialog sets `role="dialog" aria-modal="true" aria-labelledby`, focuses the first input/select, closes on `Escape`/backdrop, and restores focus on close. EN/PL translations complete and cloud-free.
  - **E2E (`apps/web/e2e/account.spec.ts`):** fixes the LE-31 button text miss (`759945f`) and covers save as new + main, save as new version, open from app with guest CV preserved, Main CVs check, and axe accessibility checks.
  - Clean merge onto `main` (`git merge-tree --write-tree main HEAD` exit 0; note: merge LE-31 first or fast-forward through it); 0 references to task IDs, plans, or AI attribution in `git diff main...HEAD`.
- **Local checks in `C:\dev\jmac-wt\LE-32`:**
  - `pnpm turbo run build test lint` — 15/15 tasks successful.
  - Live uncached `pnpm --filter @jmac/web test` — 13 test files, 132 passed (including `AppCv.test.tsx` 11/11).
  - `pnpm --filter @jmac/web lint` — passed (0 errors).
  - `pnpm format:check` — passed (Prettier clean).
- **Sabotage repeated:** dropped `If-Match` header in `apps/web/src/features/cv-editor/appCvs.ts:47` → `AppCv.test.tsx` failed (1/11: `a CV changed elsewhere since it was chosen is not overwritten unasked`, exit code 1); restored via `git checkout --`, re-ran → 11/11 passed; `git status --short` clean.
- **Findings:**
  - `nit` `apps/web/src/features/cv-editor/AppCv.test.tsx:92` (and lines 195, 233, 261, 297): calling `useEditorStore.getState().setPath(...)` directly without wrapping in `act(...)` emits React `act(...)` warnings to stderr during Vitest runs (tests pass cleanly).
- **Verdict:** **approved (`done`)** — no `important` findings. Ready for the owner's merge (together with or after LE-31).

Post-merge (owner's merge, claude): one full check on `main` `87824f1` — format, both Release builds, pnpm 15/15, 990 passed / 0 failed / 3 skipped. `pnpm format:check` in the main checkout names only the generated local `docs/plans/PROGRESS.html` (not in the repository; clean in worktrees).
