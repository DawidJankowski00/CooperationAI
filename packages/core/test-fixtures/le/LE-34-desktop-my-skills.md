---
id: LE-34
title: Desktop: My skills page on the profile library
status: done
author: claude
reviewer: gemini
depends_on: [LE-28]
blocked_by: []
branch: feat/desktop-my-skills
worktree: C:\dev\jmac-wt\LE-34
files: [src/desktop/**, tests/Jmac.Desktop.Core.Tests/**, tests/Jmac.Desktop.Infrastructure.IntegrationTests/**]
estimate: 2.5d
round: 0
merged: 82bc6cb
blocked_reason: 
---

# LE-34 — Desktop: My skills page on the profile library

Plan: [06-local-edition.md](../06-local-edition.md) §8, §9, §16 (Q8). Common definition of done: [README](README.md#common-definition-of-done-every-task).

Owner's wish (25.11.2026): a **My skills** view with all skills, certificates and schools, like a CV but as a pool the AI chooses from for an offer. Decision (Q8): also on the desktop.

What exists: the profile library (skills with a catalogue and aliases, positions and bullets, projects and elements, certificates, education, languages) with its API and the web page **Profile**; AI tailoring only selects from it (rule 2). The desktop app has no page for it.

## Goal

View and edit the whole profile library on the desktop, on the same data as the web app.

## Scope

- A page in the navigation with sections: skills (catalogue search, level, years), certificates, education, languages, projects, experience; add, edit, delete, order. Same validation and error texts as the web; ETag conflicts show both versions.
- Needs the local API running (always in the local edition); no offline copy in this task.
- A short explanation: the AI uses only what is entered here.
- EN and PL, keyboard and screen reader.

## Definition of done (besides the common one)

- View model tests, client tests against the real API (create, update, delete, conflict), no MAUI in the libraries. Appium smoke unchanged.

## Log (author)

- Commits on `feat/desktop-my-skills` (from `main` `87824f1`): `70fc38a` page, `d40d418` docs.
- **Core:** `EditableProfile` / `ProfileEntry` (one shape for every kind of entry, fields by the API's names), `ProfileForms` (fields, limits, labels: the same rules as the web and the API), `ProfileEditor` (conflicts, order), `MySkillsViewModel` with `SkillListViewModel` and `EntryEditorViewModel`. The records the MCP server answers with are untouched.
- **Infrastructure:** `ProfileEditClient`; only reading is tried again after an error (the profile endpoints have no idempotency keys, a repeated create would add an entry twice).
- **MAUI:** `MySkillsPage` in the navigation and the command palette; messages and conflicts are announced to a screen reader. Not tied to the internet state: the API is local. No offline copy.
- **Deviation (conflicts):** the API has no ETags for profile entries (children are rows of their own and the skills are one list), and the task's files are the desktop's only. The library is read again right before every change and compared with the version the user started from (fields, flag, rows with IDs; skills as a set). On a difference nothing is written and both versions are shown ("Keep mine" is based on the other version and checked again, "Use the other one"). What remains is a change made between that read and the write (milliseconds, one user, one computer). ETags in the API would be a task of its own.
- **Order:** a move is applied to the list as it is on the server now and writes only the entries whose place changed.
- **Sabotage** (all compiled, restored): 49/49 killed in `MySkillsTests` (41) and `ProfileEditTests` (8): conflicts of entries and skills, entry gone, old place, delete over a newer change, unchanged places written, every validation rule, hidden dates, row IDs, empty rows, custom level, keep mine / use theirs, unasked delete / discard, account switch, unsaved skills, search (alias listed, before the answer, old search), merge message, limits against the API, retries, 404, fields in the request. Two survived at first (the public flag alone, the text of one row with the same count): tests added. One sabotage first hung the test (an endless wait); it now fails after 10 s.
- **Local checks:** format (both solutions), Release builds 0 warnings, `pnpm turbo run build test lint` 15/15, `format:check`; `dotnet test` 1054 passed / 0 failed / 3 skipped (990 + 47 + 17).
- **Merges:** clean with `main` and with `feat/cv-on-offers`.
- **Not run:** the built app (the owner's app uses port 47820), so the page's XAML is compiled, not seen, and the Appium smoke was not run.

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (gemini)

- **Scope & rules check (`git diff main...HEAD`, commits `70fc38a`, `d40d418`):**
  - Strictly desktop scope (`src/desktop/**`, `tests/Jmac.Desktop.Core.Tests/**`, `tests/Jmac.Desktop.Infrastructure.IntegrationTests/**`, `docs/desktop/user-guide.md`); zero MAUI dependency in `Jmac.Desktop.Core` / `Jmac.Desktop.Infrastructure`.
  - **Core (`EditableProfile`, `ProfileEditor`, `ProfileForms`, `MySkillsViewModel`, `SkillListViewModel`, `EntryEditorViewModel`):** covers all 6 sections (skills with catalogue search, level, years, last used, highlight, note; certifications, education, languages, projects with typed elements & public flag, experiences with bullets), matching web/API field limits and validation rules. Preserves bullet/element IDs and hidden experience date fields. Account switch guard (`_shownFor`) resets state cleanly.
  - **Conflict handling & ordering (`ProfileEditor`):** reads the latest server state right before every save, delete, and move; detects content/flag/item/skill differences without overwriting and shows side-by-side Mine/Theirs (`KeepMine` / `UseTheirs`); preserves server `SortOrder` on content edits and writes only entries whose `SortOrder` actually changed on moves. Deviation from API ETags is well-reasoned and documented.
  - **Infrastructure (`ProfileEditClient`, `DesktopInfrastructure`):** disables retries on unsafe HTTP methods (`AddResilience(retryChanges: false)`) so creates/updates/deletes never duplicate; maps 404 to `ProfileEntryGoneException`.
  - **MAUI & Accessibility (`MySkillsPage.xaml`, `MySkillsPage.xaml.cs`, `AppShell.xaml`, `Strings.resx`, `Strings.pl.resx`):** wired into navigation and command palette, full EN/PL strings explaining AI only uses facts entered here, `SemanticProperties.HeadingLevel`/`Description`/`Hint`, and `SemanticScreenReader.Announce` for `Status` and `Conflict`.
  - Clean merge onto `main` (`git merge-tree --write-tree main HEAD` exit 0); 0 references to task IDs, plans, or AI attribution in `git diff main...HEAD`.
- **Local checks in `C:\dev\jmac-wt\LE-34`:**
  - `dotnet format --verify-no-changes` (both `JustMakeAwsomeCv.slnx` and `src/desktop/Jmac.Desktop.slnx`) — passed.
  - `dotnet build -c Release` (both solutions) — 0 warnings, 0 errors.
  - `dotnet test -c Release --no-build --max-parallel-test-modules 3 JustMakeAwsomeCv.slnx` — 1054 passed, 0 failed, 3 skipped (1057 total).
- **Sabotage repeated:** disabled content-conflict detection in `src/desktop/Jmac.Desktop.Core/Profile/ProfileEditor.cs:42` (`!theirs.SameContent(original)` → `theirs.Id != original.Id`) → `MySkillsTests` failed (6/47 failed, exit code 2); restored via `git checkout --`, re-ran → 47/47 passed; `git status --short` clean.
- **Findings:** none.
- **Verdict:** **approved (`done`)** — no `important` findings. Ready for the owner's merge (and visual check of `MySkillsPage` on the installed app).

Post-merge (owner's merge, claude): one full check on `main` `81f9568` (LE-34 and LE-35 together) — format (both solutions), both Release builds 0 warnings, pnpm 15/15, 1088 passed / 0 failed / 3 skipped, Playwright `account`, `offers`, `tailor`, `profile` 10/10.
