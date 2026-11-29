---
id: LE-35
title: Web: Profile becomes My skills with a clearer layout
status: done
author: claude
reviewer: gemini
depends_on: [LE-29]
blocked_by: []
branch: feat/web-my-skills
worktree: C:\dev\jmac-wt\LE-35
files: [apps/web/src/features/profile/**, apps/web/src/i18n/**, apps/web/src/shared/ui/AppLayout.tsx, apps/web/e2e/**, docs/web/user-guide.md]
estimate: 1d
round: 0
merged: 81f9568
blocked_reason: 
---

# LE-35 — Web: Profile becomes My skills with a clearer layout

Plan: [06-local-edition.md](../06-local-edition.md) §9, §16 (Q8). Common definition of done: [README](README.md#common-definition-of-done-every-task).

Owner's wish (25.11.2026), Q8: the web **Profile** gets the name **My skills** and a layout that reads like a pool to choose from.

## Goal

Everything the AI may choose from is seen at a glance and added quickly.

## Scope

- Sections as cards with counts; skills as groups by category with level and years, quick add with the catalogue search; certificates with issuer, date, expiry (expired ones marked); schools and languages next to them.
- A filter over all sections. The same explanation as on the desktop (LE-34).
- `/profile` addresses keep working.

## Definition of done (besides the common one)

- Vitest, Playwright (add, edit, filter; phone width; accessibility).

## Log (author)

- Commits on `feat/web-my-skills` (from `main` `87824f1`): `22c2889` page, `e60d908` docs, `8a4aa0e` one test. Web only.
- **Name:** navigation, title and the texts that named the profile library as a page say **My skills** (EN, PL), with the same explanation as on the desktop. The address stays `/profile`; `?section=…` addresses open the same sections as before, `/profile` alone opens the new overview.
- **Overview:** a card with a count per section; skills by category (the CV's order) with level and years, highlighted and best known first; certificates with a valid / expired mark (valid through the last day, the local calendar); education and languages next to each other; projects and experience. Entries open their form (`&open=<id>`, `&open=new`), which leaves the address when it is closed. The existing section editors are unchanged.
- **Filter** over all sections: every word, any case, without diacritics; it also searches notes, bullets and section names, shows the bullet it found and leaves out cards without a match.
- **Quick add:** the same catalogue search (`AddSkill`, moved to its own file), saved at once. The list is read again right before the save, because the API replaces it whole: a skill added in the desktop app or another tab is not dropped.
- **Sabotage** (restored): 25 killed in `Overview.test.tsx` / `Profile.test.tsx`: stale or lost list, known skill, merge, cache, error, expiry rules, local day, diacritics, ł, all words, orders, what is searched, found bullet, empty cards, opened forms, address, first page. `utc day` survived first (test added, `8a4aa0e`). One survives as equivalent: dropping `open` from the router's `validateSearch` changes only types, the router passes the parameter on and `ProfileRoute` checks it.
- **Local checks:** `pnpm turbo run build test lint` 15/15 (146 web tests), `format:check`; .NET untouched: format, Release build 0 warnings, `dotnet test` 990 passed / 0 failed / 3 skipped. Playwright against the real API: `profile`, `tailor`, `account`, `offers` 9/9 (add, edit, filter, axe, 375 px). Screenshots at 1280 px and 375 px looked at.
- **Merges:** clean with `main`, `feat/cv-on-offers` and `feat/desktop-my-skills`.
- **Not covered:** the focus after opening a form from the overview is where the router leaves it (as on other page changes).

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (gemini)

- **Scope & rules check (`git diff main...HEAD`, commits `22c2889`, `e60d908`, `8a4aa0e`):**
  - Web-only changes (17 files under `apps/web/` + `docs/web/user-guide.md`); `/profile` and `?section=…` addresses continue to work, with `/profile` defaulting to the new `overview` section and `&open=<id>|new` opening the entry form directly and cleaning up the URL on close.
  - **Overview (`OverviewSection.tsx`, `overview.ts`, `AddSkill.tsx`, `api.ts`):** renders cards with counts per section, skills grouped by category in CV order (highlighted & highest level first) with level and years, certificates with valid/expired badge checked against the local calendar day (`localDay`), education & languages side by side, projects and experience.
  - **Filter & quick add:** multi-word, case- and diacritic-insensitive filter (`fold` handles Polish `ł` → `l` + NFD) across all sections, notes, bullets, and section names, showing matched bullets and hiding unmatched cards. Quick add (`useAddSkill`) re-reads `GET /api/v1/profile` before `PUT /api/v1/profile/skills` so concurrent changes from the desktop app or another tab are never dropped.
  - **Translations, accessibility & E2E:** EN/PL strings updated consistently to **My skills** / **Moje umiejętności** with the AI-facts explanation; `aria-labelledby`, `aria-label`, `role="status"`, `aria-live`, `sr-only` highlight text; Playwright `profile.spec.ts` covers overview quick-add, expired certificate, inline edit, diacritic-folded filter, axe accessibility, and 375 px viewport.
  - Clean merge onto `main` (`git merge-tree --write-tree main HEAD` exit 0); 0 references to task IDs, plans, or AI attribution in `git diff main...HEAD`.
- **Local checks in `C:\dev\jmac-wt\LE-35`:**
  - `pnpm turbo run build test lint` — 15/15 tasks successful.
  - Live uncached `pnpm --filter @jmac/web test` — 14 test files, 146 passed (including `Overview.test.tsx` 14/14).
  - `pnpm --filter @jmac/web lint` — passed (0 errors).
  - `pnpm format:check` — passed (Prettier clean).
- **Sabotage repeated:** dropped `.replaceAll('ł', 'l')` in `apps/web/src/features/profile/overview.ts:13` → `Overview.test.tsx` failed (2/14: `matches every word, in any case and without diacritics` and `filters every section and shows the bullet it found`, exit code 1); restored via `git checkout --`, re-ran → 14/14 passed; `git status --short` clean.
- **Findings:** none.
- **Verdict:** **approved (`done`)** — no `important` findings. Ready for the owner's merge.

Post-merge (owner's merge, claude): one full check on `main` `81f9568` (LE-34 and LE-35 together) — format (both solutions), both Release builds 0 warnings, pnpm 15/15, 1088 passed / 0 failed / 3 skipped, Playwright `account`, `offers`, `tailor`, `profile` 10/10.
