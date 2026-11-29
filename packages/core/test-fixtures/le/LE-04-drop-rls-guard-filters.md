---
id: LE-04
title: Drop RLS and guard the UserId filter with architecture tests
status: done
author: gemini
reviewer: claude
depends_on: [LE-01]
blocked_by: []
branch: feat/guard-user-id-filters
worktree: C:\dev\jmac-wt\LE-04
files: [src/backend/Jmac.Infrastructure/Persistence/RowLevelSecurity.cs, src/backend/Jmac.Infrastructure/Persistence/DatabaseInitializer.cs, src/backend/Jmac.Infrastructure/Persistence/SessionContextInterceptor.cs, tests/Jmac.ArchitectureTests/**]
estimate: 0.5d
round: 1
merged: 078a437
blocked_reason:
---

# LE-04 — Drop RLS and guard the UserId filter with architecture tests

Plan: [06-local-edition.md](../06-local-edition.md) §4 (RLS removed), AGENTS.md rule 6. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

With RLS gone, the EF Core `UserId` filter is the only guard, and tests make sure it stays everywhere.

## Scope

- Delete `RowLevelSecurity`, the session-context interceptor and their calls.
- Architecture test: every entity implementing `IUserOwned` in every module context has a query filter that compares `UserId` with the current user.
- Architecture test: `IgnoreQueryFilters()` appears only in an allowlist of files (source scan), each entry with a reason.
- Integration test: a second user cannot read or change the first user's offers, files, reminders, CVs and profile entries through the endpoints (extend the existing ones if they exist).

## From the spike (LE-00)

- Delete `RowLevelSecurityTests` (4 tests, skipped in LE-01) and replace them with the architecture and cross-user tests of this task.

## Definition of done (besides the common one)

- Sabotage: removing the filter of one entity, and adding an `IgnoreQueryFilters()` outside the allowlist, each fail a test.

## Notes

- **From LE-01 (already on its branch):** `RowLevelSecurity`, `SessionContextInterceptor` and `RowLevelSecurityTests` are deleted. What is left here is the two architecture tests and the cross-user integration tests.

## Log (author)

Implemented on branch `feat/guard-user-id-filters` (`cf5d969`):

- Verified `RowLevelSecurity`, `SessionContextInterceptor`, and `RowLevelSecurityTests` are already absent from `src/` and `tests/` (removed in LE-01).
- **Architecture tests** (`tests/Jmac.ArchitectureTests/UserIdFilterGuardTests.cs`):
  - `Every_user_owned_entity_in_every_module_dbcontext_has_a_current_user_query_filter`: discovers every concrete `DbContext` across all 6 module assemblies, checks that it inherits `ModuleDbContext`, builds its EF Core model, and inspects `GetDeclaredQueryFilters()` with an `ExpressionVisitor` to prove every `IUserOwned` entity has a filter comparing `e.UserId == CurrentUserId`.
  - `IgnoreQueryFilters_appears_only_in_allowlisted_source_files`: scans all `src/**/*.cs` files (excluding `bin/` and `obj/`) for `IgnoreQueryFilters(` calls and enforces a reviewed allowlist with documented reasons (`OfferEndpoints.cs` and `OffersSyncSource.cs`), failing on both unexpected usages and stale allowlist entries.
- **Cross-user isolation integration test** (`tests/Jmac.Api.IntegrationTests/CrossUserIsolationTests.cs`):
  - Verifies a second authenticated user cannot list, read, update, complete, restore or delete the first user's offers, files (upload/download/list/delete), reminders, CVs (including versions/restore) or profile experiences, and confirms the owner's data remains intact afterwards.
- **Sabotage proofs**:
  1. Overrode `Offer`'s query filter in `OffersDbContext.OnModelCreating` with `o => o.DeletedAt == null` (no `UserId` check) → `Every_user_owned_entity_in_every_module_dbcontext_has_a_current_user_query_filter` failed (`OffersDbContext.Offer is missing a UserId == CurrentUserId query filter.`).
  2. Added `.IgnoreQueryFilters()` to `CvEndpoints.ListAsync` (outside the allowlist) → `IgnoreQueryFilters_appears_only_in_allowlisted_source_files` failed (`IgnoreQueryFilters() is not allowed outside the reviewed allowlist: src/backend/Jmac.Modules.Cv/Features/CvEndpoints.cs`).
  Restored both files; all tests pass.
- **Local checks**:
  - `dotnet format --verify-no-changes`: passed
  - `dotnet build -c Release`: passed (0 warnings, 0 errors)
  - `dotnet test -c Release --no-build`: `Jmac.ArchitectureTests` (12/12), `Jmac.Api.IntegrationTests` (282/283, 1 skipped live Gemini test), `Jmac.Mcp.IntegrationTests`, `Jmac.Desktop.Infrastructure.IntegrationTests`, `Jmac.Desktop.Core.Tests`, `Jmac.SharedKernel.Tests` all passed (`Jmac.PdfRenderer.IntegrationTests` hits the known Playwright Chromium shell limitation)
  - `pnpm turbo run build test lint`: 15/15 tasks passed

### Repair round 1 (`966e701`)

- **Finding 1 (important) — fixed in `966e701`**: replaced the tree-wide `ExpressionVisitor` with `HasTopLevelUserIdConjunct` in `UserIdFilterGuardTests.cs`, requiring `e.UserId == context.CurrentUserId` to be either the whole filter body or a top-level `AndAlso` conjunct (rejecting `OrElse`, `Not`, and `Conditional`). Added unit test `Query_filter_checker_accepts_top_level_conjuncts_and_rejects_disjunctions_or_self_comparisons`.
  - **Sabotage proof (`OrElse`)**: changed `ModuleDbContext.BuildFilter` to `Expression.OrElse(body, Expression.Not(notDeleted))` → `Every_user_owned_entity_in_every_module_dbcontext_has_a_current_user_query_filter` failed for all 5 `ISoftDeletable` entities (`CvDocument`, `Offer`, `OfferFile`, `OfferFolder`, `OfferReminder`). Restored, green.
- **Finding 2 (nit) — fixed in `966e701`**: tightened `IsContextCurrentUserId` to require `CurrentUserId` on a `ConstantExpression` of `ModuleDbContext` (or `ICurrentUser.UserId` on an `ICurrentUser` instance), rejecting `e.UserId == e.Parent.UserId` (covered in the checker unit test).
- **Finding 3 (nit) — fixed in `966e701`**: added an assertion in `Every_user_owned_entity_in_every_module_dbcontext_has_a_current_user_query_filter` that any entity defining a `UserId` property must implement `IUserOwned`.
- **Checks after repair**: `dotnet format --verify-no-changes` OK, `dotnet build -c Release` OK (0 warnings, 0 errors), `Jmac.ArchitectureTests` 13/13 OK, `CrossUserIsolationTests` 1/1 OK, `pnpm turbo run build test lint` 15/15 OK.

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (claude)

Reviewed `cf5d969` (`git diff main...HEAD`, base `bc7a87d`). `dotnet format --verify-no-changes` OK, `dotnet build -c Release` OK (0 warnings), `Jmac.ArchitectureTests` 12/12, `CrossUserIsolationTests` 1/1.

Sabotage repeated: `// x.IgnoreQueryFilters()` appended to `CvEndpoints.cs` → `IgnoreQueryFilters_appears_only_in_allowlisted_source_files` fails. Restored.

**1. important — the filter guard accepts a filter that does not restrict to the user.** `UserIdFilterGuardTests.cs` (`ComparesUserIdToCurrentUser` / `UserIdComparisonFinder.VisitBinary`) only looks for an `e.UserId == CurrentUserId` node *anywhere* in the filter. Sabotage: in `ModuleDbContext.BuildFilter` the soft-delete part combined with `OrElse(body, Not(notDeleted))` instead of `AndAlso(body, notDeleted)` — i.e. "my rows OR any deleted row" — and both `UserIdFilterGuardTests` still pass, while every user would read every other user's soft-deleted offers, folders and CVs (the sync feed returns tombstones). Same hole for `e.UserId == CurrentUserId || <anything>`. The guard must require the comparison to be the whole body or a conjunct of a top-level `AndAlso` chain (never under `OrElse`, `Not` or a conditional). Add a unit test of the checker itself with a few hand-built lambdas (plain equality → ok, `AndAlso` → ok, `OrElse` → refused, `e.UserId == e.Other.UserId` → refused) and repeat the `OrElse` sabotage in the Log.

**2. nit — the right-hand side check is loose.** `IsCurrentUserId` accepts any member called `UserId`/`CurrentUserId` on any expression, so `e.UserId == e.Parent.UserId` passes. Require the member to be on the context instance (a `ConstantExpression` of a `ModuleDbContext`), which is what `BuildFilter` generates.

**3. nit — entities with a `UserId` but without `IUserOwned` are invisible.** Today every such entity implements it (checked: `AiUsageDaily` does), but a new entity that forgets the interface skips the guard silently. A third assertion: every entity type with a `UserId` property implements `IUserOwned` (with an allowlist if ever needed). `LocalClient` (LE-09, merged) has no `UserId` and needs no entry.

Verdict: **repair** (finding 1).

## Review round 2 (claude)

Checked repair `966e701` (`git diff cf5d969..HEAD`). `dotnet format --verify-no-changes` OK, build OK, `Jmac.ArchitectureTests` 13/13.

1. **important (guard accepts an OR filter)** — fixed: only the whole body or a top-level `AndAlso` conjunct counts; the checker has its own test (equality, both `AndAlso` orders, `OrElse`, `Not`, conditional, `e.UserId == e.Parent.UserId`). Sabotage repeated: `OrElse(body, Not(notDeleted))` in `ModuleDbContext.BuildFilter` → `Every_user_owned_entity_…` fails. Restored, green.
2. **nit (loose right-hand side)** — fixed: `CurrentUserId` must sit on a `ModuleDbContext` constant.
3. **nit (`UserId` without `IUserOwned`)** — fixed: new assertion in the entity test.

Verdict: **done**.
