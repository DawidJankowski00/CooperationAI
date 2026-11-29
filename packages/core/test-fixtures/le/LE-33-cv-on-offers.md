---
id: LE-33
title: Offers: choose a saved CV, also when adding an offer
status: done
author: claude
reviewer: gemini
depends_on: [LE-28, LE-29]
blocked_by: []
branch: feat/cv-on-offers
worktree: C:\dev\jmac-wt\LE-33
files: [src/backend/Jmac.Modules.Offers/**, src/backend/Jmac.Modules.Cv/**, src/desktop/**, apps/web/src/features/offers/**, packages/api-client/**, tests/**]
estimate: 2d
round: 0
merged: 1b8a2eb
blocked_reason: 
---

# LE-33 — Offers: choose a saved CV, also when adding an offer

Plan: [06-local-edition.md](../06-local-edition.md) §9, §16 (Q11). Common definition of done: [README](README.md#common-definition-of-done-every-task).

Owner's wish (25.11.2026): add saved CVs to chosen offers and choose one while adding an offer. Decision (Q11): the offer remembers the CV version and its PDF goes into the offer's `CV` folder.

What exists: `Offer.SentCvVersionId` and `AttachSentCv` in the domain and the field in the API's answer, but no endpoint or page uses them.

## Goal

An offer shows which CV version it goes with; it can be chosen or changed on the web and on the desktop, also in the new-offer form.

## Scope

- API: set and clear the CV version of an offer (ETag, idempotency, the version must be the user's), also in creating an offer; in the sync feed. Modules stay apart: the offers module checks the version through a shared contract.
- The PDF of that version (the existing renderer) is stored as a file of the offer in its `CV` folder, named after the CV and version; choosing another version adds its PDF and never deletes the earlier one. Without a browser for PDFs the link is still set and the file is made later ("Make PDF").
- Web and desktop: the CV in the offer's details (name, version, open PDF) and a list of saved CVs (the main one of the offer's CV language first) in the details and in the new-offer form. Offline on the desktop: the choice waits in the outbox.
- MCP `get_offer`: the CV's name and version (no contact details).

## Definition of done (besides the common one)

- API integration tests (another user's version refused, 412, idempotent create, sync feed), desktop tests (outbox, file in the folder), Vitest and Playwright. Migration only if needed; API backward compatible.

## Log (author)

- Commits on `feat/cv-on-offers` (from `main` `dc4bc33`): `a6cfd22` API, `5537121` web, `47d0817` desktop + MCP, `8772bdb` docs + Playwright.
- **API:** `PUT /offers/{id}/cv` (set / clear, If-Match, idempotent, `cv_version_invalid`), `POST /offers/{id}/cv/pdf` (PDF into the offer's `CV` folder, once per identical content; 409 `offer_without_cv` / `cv_version_gone`, 503 `pdf_unavailable`), `CvId`/`CvVersionNo` in creating an offer, `SentCvLabel` in the details and the sync feed. Offers reach CVs only through `ICvVersions`. Migration `OfferCvLabel` (one nullable column); the OpenAPI change only adds.
- **Web:** card "CV for this offer" and a picker in the new-offer form. CVs made for the offer come first, then the main CV of its CV language. The PDF is asked for after the choice is saved; its failure keeps the choice and has a retry button. A new offer's PDF runs while the offer opens (the card reads the mutation's state).
- **Desktop:** `PendingKind.SetCv` in the outbox (an older version leaves it waiting as `Unknown`), local migration `OfferCv` (two nullable columns). The CV of a new offer is a change of its own after the offer, so a CV deleted meanwhile never drops the offer. A refused choice goes alone, like a note. The PDF request has an HTTP client without retries (a 503 with Retry-After would hold the sync for a minute and count against the offers' circuit breaker); its failure is `SyncProblemKind.CvPdf` and never stops the sync.
- **MCP:** `get_offer` and the offer resource give the CV's label, inside `untrustedContent` (a tailored CV's name can come from the posting).
- **Deviations:** (1) no "Make PDF" button on the desktop: choosing the CV again asks for the PDF again; (2) no "open PDF" next to the label: the PDF is in the offer's files shown on the same page; (3) the desktop's PDF request is lost if the app stops between the saved choice and the request (choosing again repeats it). `FeedVersion` stays "3": no offer could have a label before this change.
- **Sabotage** (all compiled, restored): web 11/11 (`OfferCv.test.tsx`: If-Match, version, both orders, files reloaded, PDF after choosing / not after clearing / for a new offer, idempotency key, CV sent, state of another offer); desktop + MCP 23/23 (`OfferCvTests` in Core and Infrastructure, `OffersTests`, `OfferToolTests`: PDF failures, refusal, retry on the latest version, label, orders, new offer online / offline, messages, stored and queued CV, PDF not retried, 404, MCP label); API 11/11 (`OfferCvEndpointTests`: If-Match, another user's CV, deleted CV, named version, same PDF, taken name, characters, folder, new offer, clearing, validator).
- **Local checks:** format (both solutions) and Release builds 0 warnings; `dotnet test` 1024 passed / 0 failed / 3 skipped; `pnpm turbo run build test lint` 15/15; `format:check`. Playwright `offers`, `tailor`, `profile` against the real API: 5 passed and the new test failed for its own assumption (the development API has no built pages, so no PDF); after correcting it, the new test passed without the pages and with them (a real PDF printed). `offers`, `tailor` and `profile` were not repeated as a whole after that change; only the new test was changed. Screenshot at 1280 px and no horizontal scroll at 375 px checked.
- **Merges:** clean with `main` and with `feat/editor-saved-cvs`.
- **Not run:** the built desktop app (the owner's app uses port 47820), so the XAML of both screens is only compiled, not seen.

<!-- Review rounds are appended below by the reviewer: "## Review round N (model)" -->

## Review round 1 (gemini)

- **Scope & rules check (`git diff main...HEAD`, commits `a6cfd22`, `5537121`, `47d0817`, `8772bdb`):**
  - **Module boundaries & security:** `Jmac.Modules.Offers` accesses CVs strictly through `ICvVersions` in `Jmac.SharedKernel.Contracts` (`CvVersions` in `Jmac.Modules.Cv`). EF Core global `UserId` and soft-delete filters stay intact (no `IgnoreQueryFilters()`), and `GetPdfAsync` joins through `db.Documents` so deleted CVs cannot be rendered. `OfferCvEndpoints` enforces `RequireAuthorization()`, `Validate<SetOfferCvRequest>()`, `Idempotent()`, and `If-Match`.
  - **PDF storage:** `AddPdfAsync` renders before taking the DB transaction, ensures the `CV` folder exists, deduplicates by SHA-256 so identical content is added once even under concurrent requests, sanitizes filenames (`OfferCvFileName.For`), and cleans up orphan blobs if `SaveChangesAsync`/`CommitAsync` throws. Forward-only migrations (`OfferCvLabel` on API, `OfferCv` on desktop) add only nullable columns; OpenAPI change is strictly additive.
  - **Web (`OfferCvCard.tsx`, `CvSelect.tsx`, `cvChoice.ts`, `NewOfferPage.tsx`):** orders tailored CVs for the offer first, then main CV of the offer's CV language; triggers PDF creation after saving (and across navigation for new offers via `useMutationState`) with retry on failure; EN/PL translations complete.
  - **Desktop (`OfferSync.cs`, `OfferClient.cs`, `OffersViewModel.cs`, `NewOfferViewModel.cs`, XAML):** queues `PendingKind.SetCv` in the outbox (also as a separate change after creating an offer so a deleted CV never drops the new offer); retries ETag conflicts once on latest version; calls `POST /offers/{id}/cv/pdf` via a dedicated no-retry `IOfferCvPdfApi` client so a 503 never stalls sync or trips the offers circuit breaker; records `SyncProblemKind.CvPdf` / `Refused` cleanly.
  - **MCP (`OfferTools.cs`, `OfferResources.cs`):** exposes `Cv` label inside `UntrustedOfferContent` (rule 3: prompt-injection protection).
  - Clean merge onto `main` (`git merge-tree --write-tree main HEAD` exit 0); 0 references to task IDs, plans, or AI attribution in `git diff main...HEAD`.
- **Local checks in `C:\dev\jmac-wt\LE-33`:**
  - `dotnet format --verify-no-changes` (both `JustMakeAwsomeCv.slnx` and `src/desktop/Jmac.Desktop.slnx`) — passed.
  - `dotnet build -c Release` (both solutions) — 0 warnings, 0 errors.
  - `dotnet test -c Release --no-build --max-parallel-test-modules 3 JustMakeAwsomeCv.slnx` — 1024 passed, 0 failed, 3 skipped (1027 total).
  - `pnpm turbo run build test lint` — 15/15 tasks successful (`@jmac/web`: 132 passed).
  - `pnpm format:check` — passed (Prettier clean).
- **Sabotage repeated:** disabled SHA-256 deduplication in `src/backend/Jmac.Modules.Offers/Features/OfferCvEndpoints.cs:151` (`SequenceEqual(hash)` → `SequenceEqual(ReadOnlySpan<byte>.Empty)`) → `OfferCvEndpointTests` failed (2/10: `The_pdf_goes_into_the_cv_folder_once_and_another_version_next_to_it` and `Two_requests_at_once_add_one_file`, exit code 2); restored via `git checkout --`, re-ran → 10/10 passed; `git status --short` clean.
- **Findings:** none.
- **Verdict:** **approved (`done`)** — no `important` findings. Ready for the owner's merge (and visual check of the desktop XAML screens on the installed app).

Post-merge (owner's merge, claude): one full check on `main` `1b8a2eb` — format (both solutions), both Release builds 0 warnings, pnpm 15/15, 1024 passed / 0 failed / 3 skipped.
