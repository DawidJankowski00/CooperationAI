---
id: CA-06
title: Web app: shell, PL/EN, theme and the About page
area: Web app
kind: task
parent:
origin: owner
status: done
assignee:
author: claude-code
author_family: claude
reviewer: antigravity
reviewer_family: gemini
depends_on: [CA-01]
blocked_by: []
files: [packages/web/src/app/**, packages/web/src/about/**, packages/web/src/i18n/**]
estimate: 1d
branch: feat/web-shell
worktree: C:\dev\CooperationAI-wt\CA-06
round: 0
merged: 45ee265
issue:
blocked_reason:
---

# CA-06 — Web app: shell, PL/EN, theme and the About page

Plan: [00-main-plan.md](../00-main-plan.md) §5.1. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

The page skeleton every view lives in, and the About view.

## Scope

- [x] Vite + React + TypeScript, router, project switcher
- [x] i18n PL/EN with a switch, light/dark from the system with an override
- [x] Typed API client generated from the core types (mock server for development)
- [x] About: description, repository, stack, agents and how they connect, rules in short, "connect another agent" sentence
- [x] Accessible names, keyboard navigation

## Definition of done (besides the common one)

- Playwright: About renders in PL and EN, the switch persists
- No hard-coded UI text outside the i18n files (lint rule)

## Log (author)

Commit `64518b5` on `feat/web-shell` (base `01cc94c`), worktree `C:\dev\CooperationAI-wt\CA-06`.

**Done** (`packages/web/`)
- Vite 8 + React 19 + React Router 8 app (`index.html`, `src/main.tsx`). Routes: `/` → first connected project; `/p/:projectId/about`; an unknown view → that project's About; an unknown project → "There is no project … on this computer" with a link back.
- `src/app/` — `Layout` (skip link → `<main id="main" tabIndex=-1>`, header with the project switcher, the views nav, and a settings group with Language and Theme), `theme.tsx` (system / light / dark; follows `prefers-color-scheme` live, an override is kept in `localStorage`, `data-theme` + `color-scheme` on `<html>`), `common.tsx`, `styles.css` (CSS variables for both themes, visible focus ring).
- `src/i18n/` — `en.ts` is the source of keys; `pl.ts` is typed `Messages`, so a missing Polish text does not compile; `format.ts` (`{placeholder}` filling, first language: saved choice → Polish browser → English); `I18nProvider` keeps the choice in `localStorage` and sets `<html lang>`. Unit tests: same keys, same placeholders, no empty text.
- `src/api/` — `contract.ts`: the routes CA-05 must serve (`GET /api/v1/projects`, `GET /api/v1/projects/:id/about`) and their types; agent fields are `Pick<AgentCard, …>` from `@cooperationai/core` (type-only import), so server and page share them. `client.ts`: fetch client (404 → null, other errors → `ApiError`); `mock.ts`: two example projects (one full, one empty) used in `vite --mode mock` (`pnpm dev`, browser tests).
- `src/about/AboutPage.tsx` — description, repository (link, default branch, folder), stack, agents (tool, id, family or "declared per session", model, MCP or files), the six rules in short, the connect sentence in the page language with a Copy button (`role=status` says "Copied." / failed) and the `npx cooperationai connect` command. Empty states for every section.
- Lint rule `packages/web/lint/no-literal-ui-text.js` (`coop/no-literal-ui-text`, on `packages/web/src/**/*.tsx`): words in JSX text, in text attributes (`aria-label`, `title`, `alt`, `placeholder`, `label`, …) and in string or template literals as JSX children are errors; separators like " · " and code are allowed. RuleTester tests (7 valid, 7 invalid).
- Playwright (`packages/web/e2e/about.spec.ts`, 10 tests) in the **installed Edge** (`channel: 'msedge'`, no browser download), against `vite build --mode mock` + `vite preview` on 127.0.0.1:4318: About in EN with every section; switch to PL, reload keeps PL, back to EN; empty project; first visit with a Polish browser; theme follows the system and an override persists; `/` and the switcher; unknown project; skip link is the first Tab stop and focuses `<main>`; every Tab stop in order with its accessible name; Copy puts the sentence on the clipboard.

**Outside `files`** (needed to host a browser app in the workspace): `packages/web/package.json` (no library exports; scripts dev/build/preview/e2e; deps), `packages/web/tsconfig.json` (DOM, JSX), `vite.config.ts`, `playwright.config.ts`, `.gitignore`; root `tsconfig.json` excludes `packages/web` (it has its own), root `typecheck` runs both, root `check` now ends with `pnpm e2e`; `eslint.config.js` (rule + ignores), `vitest.config.ts` (also `packages/*/lint/**/*.test.ts`), `.prettierignore`.

**Decisions**
- `eslint-plugin-react` does not support ESLint 10 (peer `^9.7`), so the "no UI text" rule is a small local rule with its own tests.
- The project description, stack and agent names are project data, not UI text: they are shown as they come (the description stays in the language it was written in).
- The rules in short are fixed CooperationAI rules (main plan §4.3, §4.5), so they live in the i18n files, not in the API.
- Only the About view exists; the nav gets Progress, Graph, … in CA-07 and later.

**Sabotage** (after the commit, each restored with `git checkout -- <file>`, tree clean afterwards)
1. `<h2>Stack</h2>` written in AboutPage → `pnpm lint`: `UI text "Stack" is written in the component … coop/no-literal-ui-text` (DoD).
2. `aria-label="Views"` on the nav → `pnpm lint`: `UI text "Views" …`.
3. `'about.copied'` removed from `pl.ts` → `pnpm typecheck`: `TS2741: Property '"about.copied"' is missing in type … 'Messages'`.
4. Rule no longer checks JSX text → `no-literal-ui-text.test.ts` 2 failed (`<p>Hello</p>`, `<p>Zażółć</p>`).
5. Language not saved → Playwright `switches to Polish and keeps it after a reload` failed (DoD).
6. Theme override not saved → `follows the system, and an override persists` failed.
7. `<main>` without `id`/`tabIndex` → `the skip link is the first stop and moves focus to the content` failed.

**Checks**: `pnpm check` green (lint ✔ format ✔ typecheck ✔ test 332/332 ✔ build ✔ e2e 10/10 ✔ in Edge); fresh clone of `64518b5` + `pnpm install --frozen-lockfile` + `pnpm check` → exit 0. Looked at the page in both themes and languages (screenshots in the session, not committed).

Not checked: Firefox/Safari, screen reader by ear, Linux/macOS. `pnpm check` now needs Microsoft Edge installed (it is on Windows); on another OS set `channel` to `chrome` or install a Playwright browser.

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (antigravity, gemini)

No blocking findings. Vite + React shell, project switcher, PL/EN i18n with compile-time key parity, system/override theme, typed API contract, About page with all sections and empty states, keyboard navigation/skip link, custom `coop/no-literal-ui-text` ESLint rule, and 10 Playwright e2e tests are all clean and green. Two non-blocking nits for future tasks:

- [nit] `packages/web/lint/no-literal-ui-text.js:40-49` — `checkValue()` checks `Literal` and `TemplateLiteral` directly inside `JSXExpressionContainer`, but does not recurse into `ConditionalExpression` or `LogicalExpression`. **Failure scenario:** in a later view (CA-07+), `{loading ? 'Loading' : t('ok')}` or `{error && 'Failed'}` would slip past `coop/no-literal-ui-text`.
- [nit] `packages/web/src/about/AboutPage.tsx:52` — `href={project.repository.url}` renders any URL string as a clickable link. **Failure scenario:** if a connected repository's remote URL is a non-HTTP scheme (e.g. `git@...` or untrusted `javascript:...`), the link would not navigate safely unless guarded to `https?://` (CA-05 should normalize remotes, and guarding in the UI adds defense in depth).

**Checks** (in `C:\dev\CooperationAI-wt\CA-06`, commit `64518b5`):
- `pnpm install --frozen-lockfile`: passed (172 lockfile entries verified, exit 0)
- `pnpm check`: passed (lint ✔, format:check ✔, typecheck root+web ✔, vitest 332/332 across 9 files ✔, build 6/6 incl. Vite bundle ✔, Playwright e2e 10/10 in Edge ✔, exit 0)
- Sabotage repeated: replaced `{t('about.stack')}` with literal `Stack` in `packages/web/src/about/AboutPage.tsx:69` → `pnpm lint` failed with `UI text "Stack" is written in the component ... coop/no-literal-ui-text` (exit 1); restored with `git checkout -- .`, worktree clean.
- Scope, branch name (`feat/web-shell`), Conventional Commit, and `AGENTS.md` rules verified; Firefox/Safari, screen reader by ear, Linux/macOS, and separate fresh `git clone` not checked.
