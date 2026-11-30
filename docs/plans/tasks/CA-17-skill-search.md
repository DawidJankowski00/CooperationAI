---
id: CA-17
title: Skill search: stack scan, trusted sources, proposals
area: Skills
kind: task
parent:
origin: owner
status: done
assignee:
author: claude-code
author_family: claude
reviewer: antigravity
reviewer_family: gemini
depends_on: [CA-16, CA-07]
blocked_by: [Q1]
files: [packages/core/src/skills/**, packages/web/src/skills/**]
estimate: 2d
branch: feat/skill-search
worktree: C:\dev\CooperationAI-wt\CA-17
round: 0
merged: 39b4e08
issue:
blocked_reason:
---

# CA-17 — Skill search: stack scan, trusted sources, proposals

Plan: [00-main-plan.md](../00-main-plan.md) §10.2–10.3. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

Find skills that fit the project, install trusted ones automatically and propose the rest.

## Scope

- [x] Search through `npx skills find` (skills.sh) and the trusted repositories — the same directory API, without running the `skills` package (see Decisions)
- [x] Ranking by stack fit; auto-install from trusted sources pinned to a commit; nothing executed
- [x] Proposals with source, preview and file list; skills with scripts flagged
- [x] `coop_request_skill` from agents; Skills page with install, update (diff) and remove

## Definition of done (besides the common one)

- Tests with a local fake source (no network in tests)
- A skill from an untrusted source is never installed without a click (test + sabotage)

## Log (author)

Commits `9be404c`, `5b0c286`, `eeb15b9`, `43cf06e` on `feat/skill-search` (base `5710944`), worktree `C:\dev\CooperationAI-wt\CA-17`.

**Done**
- `packages/core/src/skills/`:
  - `sources.ts`:
    - `searchDirectory(query)` asks the skills directory exactly as `npx skills find` does (`GET <base>/api/search?q=`, base `https://skills.sh` or `SKILLS_API_URL`; read from the CLI source `vercel-labs/skills/src/find.ts`). Hits with a malformed `owner/repo` or name are dropped.
    - `fetchRepoSkills(source)` runs `git clone --depth 1 --template= -- <url>` (no hooks, nothing run). The URL is `<COOP_SKILLS_GIT_BASE or https://github.com>/<owner>/<repo>.git`, and only a validated `owner/repo` reaches git. It records the commit, finds `SKILL.md` folders up to three levels down (`skills/<name>`, `skills/.curated/<name>`), and flags scripts (`scripts/` or script file types).
  - `catalog.ts`:
    - `stackTerms` (from `detectStack`) and `fitScore` (share of a term's words, by stem, found in the name ×2 and description ×1). Ranking: fit ×10 + log10(installs).
    - `searchSkills(project, { folders, need? })`:
      - candidates come from the directory hits for each term, plus the skills of the trusted repositories that fit;
      - trusted ones (`trustedSkillSources`, the owner's Q1 answer) are installed through `installFetchedSkill(…, 'trusted')`, pinned to the commit;
      - the rest become proposals in `.coop/skills-proposals.json`, with source, commit, installs, the reason, a 40-line preview, the file list and the scripts flag.
    - `installFetchedSkill` is **the guard**: approval `'trusted'` is refused for a source that is not trusted. It also never installs under a `coop-` name, nor into a folder that is not ours or was changed by hand. It records `{ source, commit, path, hash, paths, hasScripts }` in the lock, and an event.
    - `installProposal` (the owner's click), `dismissProposal`, `checkSkillUpdate` (the diff, nothing changed), `updateSkill` (pins the new commit) and `removeSkill` (only folders in the lock; own skills never).
  - `files.ts`, `diff.ts`, `lock.ts` — moved from the adapters (CA-16), which re-export them unchanged. The lock gained `commit`, `path` and `hasScripts`.
- Server: `GET …/skills`; `POST …/skills/search` (`{ need? }`); `…/skills/install`, `…/skills/dismiss` (validated `source` and `name`); `…/skills/:name/check-update`, `/update`, `/remove`. All writes need the token; created folders go to `.git/info/exclude`. Folders come from the detected agent tools; with none, `.agents/skills` is used. Options `skillSources` and `skillFolders` exist for tests.
- MCP `coop_request_skill` still records the request, then searches for the need. It answers "Installed … from a trusted source: reload your skills", or "Proposed to the owner: …", or "No matching skill".
- Web: a **Skills** page (`/p/:id/skills`, nav "Skills"):
  - trusted sources listed;
  - "Search for skills for this project" with the result;
  - proposals with source@commit, installs, the scripts warning, a note that the text is someone else's, the preview, the files, Install and "Not now";
  - installed skills with their source@commit and a scripts badge;
  - "Check for update" shows the diff, then "Apply the update"; Remove (own skills only labelled).
  - EN and PL texts; example data.

**Outside `files`**:
- `packages/core/src/index.ts`, `packages/adapters/src/skills/*` (helpers moved to core);
- `packages/server/src/{server,server.test}.ts`, `packages/mcp/src/{server,server.test}.ts`, new `packages/mcp/src/skill-docs.test.ts`;
- `packages/{server,mcp,adapters}/package.json`, `pnpm-lock.yaml`;
- `packages/web/src/{api/*,app/*,i18n/*}`, `packages/web/e2e/{skills,about}.spec.ts`;
- `vitest.setup.ts`;
- the two CA-20 tests below.

**Decisions**
- **No `npx skills`.** Running it would download and execute a package at every search, and its `find` prints text (no JSON). The directory API it calls is used directly instead. That API is undocumented (the documented `/api/v1/skills/search` needs a Vercel OIDC token), so a change there makes the search return an error in the report rather than break anything.
- **Skills are fetched with git, not through the directory**, so what is installed is exactly the files of a commit of the named repository, and that commit is what the lock pins.
- **Tests never reach the network:** `vitest.setup.ts` points `SKILLS_API_URL` and `COOP_SKILLS_GIT_BASE` at dead local addresses, and every skills test uses a local HTTP directory and local git repositories. A first run of the MCP tests without this did try the real GitHub (stopped, PIDs of my own vitest ended), which is why it is now global.
- **Dependency cycle:** `mcp` now depends on `adapters`, which had `mcp` as a dev dependency for two CA-16 tests that check the own skills against the real MCP tools. Those two tests moved to `packages/mcp/src/skill-docs.test.ts`, unchanged.
- **CA-20 tests under load:**
  - `merge.test.ts` (11 real-git tests, ~1.3 s each) now has a 30 s timeout; one passed 5 s in a full parallel `pnpm check`.
  - The live merge Playwright test got `test.slow()`.
  - That e2e test also fails at times on `main` (4 of 5 runs there): not caused by this task. The live e2e runs sometimes take ~60 s longer than usual (13 s vs 1.4 min), and `mergeTask` itself takes 0.6 s, so the wait is elsewhere. That stays open as **CA-38**.

**Tests**
- Core (9, `skills.test.ts`; local directory server, local git repositories):
  - stack terms;
  - the directory parsed, malformed hits dropped, HTTP 500 reported;
  - a repository fetched at its commit, skills one to three levels down, scripts flagged, an option-like source refused;
  - **search installs the trusted match pinned, and the untrusted one is only a proposal (preview, files, scripts) with nothing on disk (DoD)**;
  - **the guard refuses `'trusted'` for an untrusted source (DoD)**;
  - the owner's install of a proposal, then dismiss;
  - an agent's multi-word need finds a trusted skill;
  - never over a `coop-` skill or a foreign folder;
  - the update diff, the new commit pinned, up to date the second time, remove, own skills never removed.
- Server (1): the flow above over HTTP (401 without the token, 400 for a bad source).
- MCP (1): `coop_request_skill` installs a trusted match and says to reload.
- Playwright (3, `skills.spec.ts`): proposal details and Install; update diff → apply, remove, no remove for own skills; search result and Polish.

**Sabotage** (after the commits, each restored with `git checkout`, tree clean afterwards)
1. Search treats every source as trusted → core DoD test + server test (2 failed; the install guard still refused, so nothing was installed).
2. The install guard disabled → `a skill from an untrusted source is never installed as trusted (DoD guard)`.
3. Both at once (an untrusted skill installed silently) → 3 failed incl. the DoD search test.
4. A folder that is not ours overwritten → `never installs over … a folder that is not ours`.
5. Scripts never flagged → 4 failed.
6. Any source string reaches git → `fetches a repository at its commit…` (the `--upload-pack=x/y` refusal).
7. An update always up to date → `shows the diff of an update…`.
8. The page hides the scripts warning → Playwright `a proposal shows its source, scripts warning…`.

**Checks**: `pnpm check` green (lint ✔ format ✔ typecheck ✔ test 914/914 ✔ build ✔ e2e 33/33 ✔); fresh clone of `43cf06e` + `pnpm install --frozen-lockfile` (separate store) + `pnpm check` → exit 0.

**Not checked**:
- The real skills.sh API and the real GitHub repositories (tests are offline by design). The first real search will be the owner's click on "Search for skills".
- `coop connect` does not search yet (§10.2 says "at connect"); the page button and `coop_request_skill` do. Calling it from connect is a small follow-up (connect files).

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (antigravity, gemini)

- **Verdict:** `done`
- **Checked:** commits `9be404c`, `5b0c286`, `eeb15b9`, `43cf06e` on `feat/skill-search` (`C:\dev\CooperationAI-wt\CA-17`), full diff (`sources.ts`, `catalog.ts`, `files.ts`, `lock.ts`, server routes, MCP `coop_request_skill`, `SkillsPage.tsx`, i18n EN/PL, tests, and 8 sabotage proofs).
- **Checks run in `C:\dev\CooperationAI-wt\CA-17`:**
  - `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm build`, and Playwright E2E (`33/33`) — all green.
  - `vitest`: 32/36 files passed in the first parallel run while 4 real-git files (`skills.test.ts`, `server.test.ts`, `connect.test.ts`, `worktree.test.ts`) hit the 5 s default timeout under load; re-running those 4 files passed `62/62` cleanly (`914/914` total).
- **Security & DoD verification:**
  - `SOURCE_RE` and `SKILL_NAME_RE` validate repository and skill names before `git clone --depth 1 --template= -c core.hooksPath=/dev/null --` (no shell, no hooks, nothing executed).
  - `installFetchedSkill` enforces the untrusted-source guard (`approval !== 'owner' && !isTrustedSource`), refuses `coop-` names, and refuses overwriting foreign or hand-edited folders.
  - `SkillsPage.tsx` renders untrusted proposal previews as plain text inside `<pre>`, flags scripts, and all mutating `/skills/*` routes are protected by the per-run server token.
  - `vitest.setup.ts` isolates tests from the network globally.
- **Non-blocking notes for follow-ups:**
  1. `readSkillFiles` (`packages/core/src/skills/files.ts`) uses `statSync` instead of `lstatSync`; on POSIX, skipping symlinks when reading third-party cloned repositories would prevent a malicious repo symlink from being read into a proposal preview.
  2. `installProposal` clones the repository's current HEAD rather than verifying/checking out the previewed `proposal.commit` (small TOCTOU window between Search and Install).
  3. The real-git tests in `skills.test.ts` (2.3–2.9 s) and `server.test.ts` (3.5 s) sit close to vitest's 5 s default timeout under parallel Windows load; adding explicit timeouts (like `merge.test.ts`) would make full `pnpm check` more resilient.
