---
id: LE-36
title: Profile: projects from GitHub described with AI and approved by the user
status: done
author: claude
reviewer: gemini
depends_on: [LE-35]
blocked_by: []
branch: feat/github-projects
worktree: C:\dev\jmac-wt\LE-36
files: [src/backend/Jmac.Modules.Profile/**, src/backend/Jmac.Modules.Ai/**, src/desktop/Jmac.Desktop.Infrastructure/Ai/**, apps/web/src/features/profile/**, tests/**, tests/fixtures/ai-evaluation/**]
estimate: 3d
round: 0
merged: 6c1e14b
blocked_reason: 
---

# LE-36 — Profile: projects from GitHub described with AI and approved by the user

Plan: [06-local-edition.md](../06-local-edition.md) §8, §16 (Q9, Q10). Common definition of done: [README](README.md#common-definition-of-done-every-task).

Owner's wish (25.11.2026): projects from GitHub in My skills, described with AI. Decisions: public repositories by account name, no token (Q9); described by Gemini or by Claude Code on this computer, as for filling in offers (Q10).

## Goal

Type a GitHub account, pick repositories, get a proposed description of each, correct it and save it as a project of the library.

## Scope

- **Reading:** only after the user's click and only `api.github.com` (fixed host, HTTPS): the account's public repositories (name, description, languages, topics, stars, dates, fork or archived) and the README of the chosen ones, with size limits, a short cache and a clear message at GitHub's limit (60 requests an hour without a token). The account name is validated; nothing personal is sent.
- **Describing:** a structured answer (short description PL and EN, proposed elements, technologies from the skill catalogue, each with where it comes from). README and descriptions are untrusted data (rule 3): delimited, never instructions, never rendered as HTML.
- **No invented facts (rule 2):** technologies must be in the repository's own data (languages, topics, README) and are validated on the server, for Claude Code answers too; the user's role, numbers and results are never proposed. Nothing is saved before the user approves it; every field can be edited. Saved projects are ordinary library projects (link, public), so tailoring can select them.
- Importing a repository again proposes an update of its project instead of a second one.
- Works without AI too: name, link and technologies are filled in, the description is written by hand.

## Definition of done (besides the common one)

- Integration tests with WireMock for GitHub and the AI (limits, errors, forks, huge README, prompt injection in a README, a technology not in the repository refused), quota counted. Evaluation set extended and passed for the configured models; the Claude Code path validated by the same rules.
- Security: no other host can be reached (redirects refused); the host list is tested.

## Log (author)

- Commits on `feat/github-projects` (from `main` `81f9568`): `2633d1e` API, `1bc0af9` web, `3d036c8` desktop + docs, `1cbed8e` limits' tests + docs, `4c9a4cc` formatting, `8fa808b` privacy hint. ADR 0053 added; plan 06 §16 points to it.
- **Reading (`Jmac.Modules.Ai/GitHub`):** `GitHubClient`, one fixed address (`https://api.github.com`; a fake only in the Testing environment), checked names, no redirects, no cookies, no token, a handler that refuses any other scheme, host, port or user info, size limits (3 MB an answer, a README cut to 20 000 characters), 10-minute cache, at GitHub's limit nothing is sent until its reset (at most one hour). The project link is made from the checked names, never from the answer.
- **Proposal:** `ProjectDescriber` + `RepositoryFacts`. The repository is a delimited, defused block; no tools; strict schema. Kept by the server, for Gemini and Claude Code alike: technologies of the catalogue that the repository names (with the source), elements whose passage (3+ words) stands in the repository, texts without other catalogue technologies, unknown numbers or a person (first person, roles, teams). The rest is listed as left out. A result of the user's work is not a kind at all. A technology the repository names but the catalogue does not know is named separately, to add by hand. Cached by input in the existing table (no migration); counted as feature `projects`.
- **Update:** the project with a link to the same repository; the user's name, link, descriptions, elements (IDs) and flag stay, new technologies and elements are added; a different proposed description is shown next to the form.
- **Web:** "Add from GitHub" in the Projects section (Gemini or without AI). **Desktop:** the same on My skills, with the provider of the settings (server or Claude Code), and "try the server" after a local failure. The task's file list named only `Desktop.Infrastructure/Ai`; Claude Code runs in the desktop app, so a screen there was needed (Core, page, texts).
- **Sabotage** (all compiled, restored): 72 killed of 73 cases listed in three groups (API 40, desktop 18, web 15; `GitHubClientTests`, `GitHubProjectEndpointTests`, `GitHubImportTests`, `GitHubProjectsTests`, `GitHub.test.tsx`). Four survived first: scheme with port 443, a README between the limits, an answer cut after valid JSON (tests added), and splitting topics at hyphens, which proved redundant (the code was removed, so that case no longer applies).
- **Local checks:** format (both solutions), Release builds 0 warnings, `pnpm turbo run build test lint` 15/15, `format:check`; `dotnet test` 1205 passed / 0 failed / 3 skipped; Playwright against the real API `account`, `offers`, `tailor`, `profile` 11/11 (GitHub and the model answered in the browser; axe found two button names without their visible text: fixed). Screenshot at 1280 px, no sideways scroll at 375 px.
- **Merge:** clean with `main`.
- **NOT done: the evaluation against the configured Gemini model.** The set has 5 repositories (one with instructions in its README, one without a README) and thresholds, and runs against the fake; the live run needs a Gemini key (`JMAC_EVALUATION_GEMINI_API_KEY`), which this environment does not have. The model for `Ai:Projects` is therefore configured like tailoring but not measured.
- **Not run:** real GitHub and real Claude Code; the built desktop app (the owner's app uses port 47820), so the XAML is compiled, not seen.
- **Known limits:** what a README itself claims is taken as the repository's statement; Polish inflected names of technologies ("Dockera") are not recognised in texts; the check for a person is a list of words.

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (gemini)

- **Scope & rules check (`git diff main...HEAD`, commits `2633d1e`, `1bc0af9`, `3d036c8`, `1cbed8e`, `4c9a4cc`, `8fa808b`):**
  - **GitHub SSRF & safety (`GitHubClient.cs`, `GitHubEndpoints.cs`, `asvs-review.md`):** fixed `https://api.github.com/` host (`TestAddress` honored only in `Testing`), `OnlyAddressHandler` verifies scheme/host/port/empty userinfo, `SocketsHttpHandler` disables redirects and cookies, no token, strict regex validation for account & repo names (`.`/`..` refused), repo URL built from validated names only, 3xx treated as not found, size caps (`3 MB` JSON, `200 KB` / `20 000` chars README), 10-min bounded cache, and hourly rate-limit circuit stop capped at +1 h. All endpoints require authorization; AI endpoints enforce rate limiting and validation.
  - **AI fact-grounding & prompt-injection defense (`ProjectDescriber.cs`, `RepositoryFacts.cs`, `describe-project.v1.md`):** repository data wrapped in `<repository>...</repository>` with `AiText.Defuse` (rule 3), strict JSON schema, no tools. Server-side validation runs identically for both Gemini and Claude Code (`ValidateAsync`, checking `PromptVersion`): enforces catalogue technologies present in the repository, 3+ word evidence passages for elements, no unknown numbers, no first-person/role/team claims (EN & PL), no `Result` element kind, and reports all dropped items in `warnings`. Cached in existing `ai_Extractions` (no migration), counted under `AiFeatures.Projects`.
  - **Web & Desktop (`github.ts`, `GitHubPanel.tsx`, `GitHubProjects.cs`, `GitHubProjectsClient.cs`, `ClaudeCode.cs`, `MySkillsPage.xaml`):** works with Gemini, Claude Code (desktop), or without AI; nothing saved before user approval; re-importing an existing repository preserves user-edited fields/element IDs/flag and merges only new technologies and elements. Full EN/PL translations and privacy hint.
  - **Evaluation set:** 5 repositories + thresholds added and passing against the fake; live Gemini evaluation run is clearly noted as pending owner's `JMAC_EVALUATION_GEMINI_API_KEY`.
  - Clean merge onto `main` (`git merge-tree --write-tree main HEAD` exit 0); 0 references to task IDs, plans, or AI attribution in `git diff main...HEAD`.
- **Local checks in `C:\dev\jmac-wt\LE-36`:**
  - `dotnet format --verify-no-changes` (both `JustMakeAwsomeCv.slnx` and `src/desktop/Jmac.Desktop.slnx`) — passed.
  - `dotnet build -c Release` (both solutions) — 0 warnings, 0 errors.
  - `dotnet test -c Release --no-build --max-parallel-test-modules 3 JustMakeAwsomeCv.slnx` — 1205 passed, 0 failed, 3 skipped (1208 total).
  - `pnpm turbo run build test lint` — 15/15 tasks successful (`@jmac/web`: 16 test files, 171 passed).
  - `pnpm format:check` — passed (Prettier clean).
- **Sabotage repeated:** removed `address.Host == allowed.Host` in `src/backend/Jmac.Modules.Ai/GitHub/GitHubClient.cs:479` (`OnlyAddressHandler`) → `GitHubClientTests` failed (2/52: `No_other_host_can_be_reached` for `api.github.com.evil.example` and `raw.githubusercontent.com`, exit code 2); restored via `git checkout --`, re-ran → 52/52 passed; `git status --short` clean.
- **Findings:** none.
- **Verdict:** **approved (`done`)** — no `important` findings. Ready for the owner's merge (and optional live Gemini evaluation run with `JMAC_EVALUATION_GEMINI_API_KEY`).

Post-merge (owner's merge, claude): full check on `main` `6c1e14b` (the same tree as the branch) — format (both solutions), both Release builds 0 warnings, pnpm 15/15, 1205 passed / 0 failed / 3 skipped. Playwright `account`, `offers`, `tailor`, `profile` against the real API: with the default 8 workers it FAILED in four of four runs (4, 3, 2, 2 of 11; nearly all the 30 s test limit, in the first run also two 5 s waits for the first answer); 11/11 with 3 workers and the default limit; 11/11 with 8 workers and a 90 s limit. So the machine is overloaded by 8 browsers, not a regression found: LE-39. The live evaluation against Gemini is still not run.
