---
id: LE-03
title: Upsert instead of MERGE and search with Polish letters
status: done
author: claude
reviewer: gemini
depends_on: [LE-01]
blocked_by: []
branch: feat/sqlite-polish-search
worktree: C:\dev\jmac-wt\LE-03
files: [src/backend/Jmac.Modules.Ai/Persistence/AiDbContext.cs, src/backend/Jmac.Modules.Offers/**, src/backend/Jmac.Modules.Profile/**, src/backend/Jmac.Infrastructure/Persistence/*Fold*]
estimate: 1d
round: 0
merged: 1cab9c3
blocked_reason:
---

# LE-03 — Upsert instead of MERGE and search with Polish letters

Plan: [06-local-edition.md](../06-local-edition.md) §4. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

AI usage counters and every text search work on SQLite, including Polish letters.

## Scope

- Both `MERGE … WITH (HOLDLOCK)` statements → `INSERT … ON CONFLICT(…) DO UPDATE … RETURNING`.
- `jmac_fold(text)` (lower-case + diacritics removed, the same rule as the desktop in-memory search) registered on every connection (connection interceptor) and mapped with `HasDbFunction`; the 7 `EF.Functions.Like` calls use it on both sides.
- Tests skipped with `"LE-03"` un-skipped.

## Definition of done (besides the common one)

- Tests: "łódź" finds "Łódź", "slask" finds "Śląsk" (the same folding as the desktop search), `%` and `_` in the query are literal; 20 parallel AI requests count exactly 20.
- Sabotage: removing the fold or the conflict clause fails a test.

## Notes

- **From LE-01 (already on its branch):** both `MERGE` upserts in `AiDbContext` are `INSERT … ON CONFLICT … RETURNING`. What is left here is the `jmac_fold` search and a concurrency test of the two upserts. No test was skipped with `"LE-03"`.

## Log (author)

Commit fa2b62a on `feat/sqlite-polish-search` (base `4e5b9da`).

**Done**
- `SearchText.Fold` / `SearchText.Contains` in `Jmac.SharedKernel/Text`: NFD, non-spacing marks removed, ł/đ/ø mapped by hand, lower-case invariant. One rule for the API and the desktop.
- `SqlSearch` (Infrastructure): `jmac_fold` registered on every EF connection by `SqliteFunctionsInterceptor` (deterministic), mapped with `HasDbFunction` in `ModuleDbContext`; `ContainsPattern` / `PrefixPattern` fold the query and escape `\`, `%`, `_` with `ESCAPE '\'`.
- The 7 `EF.Functions.Like` calls fold both sides: offers (title, company, URL, description, notes) and skills (alias prefix, private skill name). **Bug fixed on the way:** the skill search still used SQL Server bracket escapes (`[%]`), which SQLite does not know.
- **Deviation (desktop):** the desktop search (`OffersViewModel`, `CommandPaletteViewModel`) used `CompareInfo` with `IgnoreNonSpace` of the *current culture*; under pl-PL "lodz" did not find "Łódź" (proven: the extended desktop test fails on the old code with pl-PL, passes on the new). It now uses `SearchText.Contains`, so the scope's "same rule as the desktop" holds in both directions.
- Upserts (from LE-01): `AiUsageCounterTests` runs 20 parallel `AddUserUsageAsync` + `AddModelRequestAsync` through separate contexts → exactly 20 requests, 20/40 tokens, model total 20 and returned totals 1..20. Through the API one user is capped at 10 requests/minute (rate limiter), so `AiEndpointTests.Parallel_requests_of_one_user_are_counted_exactly` sends that many in parallel and expects that many counted.
- Tests: `SearchTextTests` (unit), `SearchFoldingTests` ("łódź", "LODZ", "slask", "ŚLĄSK" find "Łódź"/"Śląsk"; `50%`, `a_b`, `x\y` literal; skill "sciezka…" finds "Ścieżka…", `%` finds nothing), desktop `Searches_regardless_of_case_also_in_polish_letters` extended under pl-PL. No test was skipped with "LE-03".

**Sabotage** (each reverted, build green after)
1. Offers `Like` on raw title/company (no fold) → 5 `Offer_search_ignores_case_and_polish_letters` cases fail.
2. `%` not escaped → `Wildcards_in_the_query_are_literal("50%")` and the skill wildcard test fail.
3. `ON CONFLICT` removed from the user usage upsert → `Twenty_parallel_requests_count_exactly_twenty` fails.
4. Skills `Like` without fold → `Skill_search_ignores_polish_letters_and_takes_wildcards_literally` fails.
5. Desktop on the old culture-aware search → the pl-PL part of the desktop test fails.

**Local checks:** `dotnet format --verify-no-changes` OK; `dotnet build -c Release` and the desktop solution 0 warnings / 0 errors; `dotnet test -c Release --max-parallel-test-modules 3` 901 total, 898 passed, 3 skipped (live AI); `pnpm turbo run build test lint` 15/15.

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (gemini)

Reviewed `fa2b62a` (`git diff main...HEAD`, base `4e5b9da`) in `C:\dev\jmac-wt\LE-03`.

**Checks**
- Hygiene: clean (no plan/agent/task-ID mentions or AI attribution in diff or commits).
- Scope & rules: all 7 `EF.Functions.Like` calls in `src/` (5 in `OfferEndpoints.cs`, 2 in `ProfileEndpoints.cs`) fold both sides with `SqlSearch.Fold` and escape wildcards with `SqlSearch.Escape`; `jmac_fold` is registered deterministically on every SQLite connection via `SqliteFunctionsInterceptor` and mapped via `HasDbFunction`; `SearchText.Fold` / `SearchText.Contains` unifies folding across API and desktop (`OffersViewModel`, `CommandPaletteViewModel`); `AiUsageCounterTests` proves 20 parallel upserts without lost updates; `SearchFoldingTests` proves Polish diacritics and literal `%`, `_`, `\`.
- Local verification:
  - `dotnet format --verify-no-changes` OK
  - `dotnet build -c Release` OK (0 warnings, 0 errors)
  - `Jmac.SharedKernel.Tests` 69/69 passed
  - `Jmac.Desktop.Core.Tests` 246/246 passed
  - `Jmac.ArchitectureTests` 13/13 passed
  - `Jmac.Api.IntegrationTests` (`SearchFoldingTests|AiUsageCounterTests|AiEndpointTests`) 40/40 passed
  - `pnpm turbo run build test lint` 15/15 passed
- Sabotage repeated: removed `%` escaping in `SqlSearch.EscapeLike` (`src/backend/Jmac.Infrastructure/Persistence/SqlSearch.cs:45`) → `SearchFoldingTests.Wildcards_in_the_query_are_literal("50%", "50% remote")` and `SearchFoldingTests.Skill_search_ignores_polish_letters_and_takes_wildcards_literally` failed; restored with `git checkout` and verified clean worktree.

**Findings**
- None (`important`: 0, `nit`: 0).

**Verdict:** `done` — ready for merge.
