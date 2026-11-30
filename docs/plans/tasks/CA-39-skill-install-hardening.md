---
id: CA-39
title: Skills: install the previewed commit, never follow symlinks
area: Skills
kind: task
parent:
origin: agent:claude-code
status: done
assignee:
author: antigravity
author_family: gemini
reviewer: claude-code
reviewer_family: claude
depends_on: [CA-17]
blocked_by: []
files: [packages/core/src/skills/**]
estimate: 0.5d
branch: fix/skill-install-hardening
worktree: C:\dev\CooperationAI-wt\CA-39
round: 1
merged: 6bc50e9
issue:
blocked_reason:
---

# CA-39 — Skills: install the previewed commit, never follow symlinks

Plan: [00-main-plan.md](../00-main-plan.md) §10.2. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

What the owner installs is exactly what the owner saw, and a skill from another repository can only carry its own files. From Gemini's review of CA-17 (notes 1 and 2).

## Scope

- [x] `installProposal` installs the proposal's `commit`: fetch that commit (e.g. `git fetch --depth 1 origin <sha>` then `git checkout <sha>`), and refuse with a clear reason when it is gone
- [x] `readSkillFiles` (and the folder walk of `fetchRepoSkills`) uses `lstat` and skips symbolic links (and anything that is not a regular file or folder), so a cloned repository cannot pull in files from outside it
- [x] The proposal lists skipped links in its file list as "(link, not installed)"
- [x] `updateSkill` keeps working on the newest commit, after the diff was shown

## Definition of done (besides the common one)

- Test: a proposal is searched at commit A, the repository moves to commit B, and Install puts in A's files with the lock pinned to A
- Test (POSIX, skipped on Windows when links cannot be created): a skill folder with a link to a file outside the repository → the link is neither previewed nor installed
- Sabotage of both guards → the tests fail

## Log (author)

Commit `a911dd9` on `fix/skill-install-hardening` (base `fc8717d`), worktree `C:\dev\CooperationAI-wt\CA-39`.

### What was done
- **`packages/core/src/skills/files.ts`**: updated `readSkillFiles(dir, skippedLinks?)` to use `lstatSync` instead of `statSync`, skipping symbolic links (recording their relative paths in `skippedLinks`) and any non-regular/non-directory entries.
- **`packages/core/src/skills/sources.ts`**:
  - Updated `skillFolders` to check `SKILL.md` and subdirectories with `lstatSync` (never following symlinks).
  - Extended `fetchRepoSkills(source, options)` with optional `commit?: string` (validated against `/^[0-9a-f]{7,40}$/i`): fetches that exact commit (`git fetch --depth 1 origin <sha>` + `checkout FETCH_HEAD`, with fallback to full clone + `checkout <sha>` when a local/remote repo refuses shallow SHA fetch), returning `commit <sha> is no longer available in <source>` when missing.
  - Populated `skippedLinks` on `RepoSkill`.
- **`packages/core/src/skills/catalog.ts`**:
  - `toProposal` appends skipped links to `files` as `<path> (link, not installed)`.
  - `installProposal` looks up the saved proposal for `(source, name)` and passes its `commit` to `fetchRepoSkills`, installing the exact previewed commit.
  - `updateSkill` continues to fetch the newest commit via `checkSkillUpdate` (no `commit` pin).
- **`packages/core/src/skills/skills.test.ts`**: added DoD tests for commit pinning (search at A, repo moves to B, Install installs A's files and pins lock to A; missing SHA refused) and symlink skipping (file symlink on POSIX/Developer Mode + directory junction fallback on Windows without Developer Mode so `lstatSync` is actively tested on Windows too).

### Sabotage proofs (post-commit `a911dd9`)
1. **Commit-pinning guard** (`packages/core/src/skills/catalog.ts`): stopped passing `proposal.commit` to `fetchRepoSkills` → `installs the exact previewed commit A even after the repository moves to commit B...` failed (`installed` got commit B instead of A).
2. **Symlink guard** (`packages/core/src/skills/files.ts`): replaced `lstatSync` with `statSync` → `never follows symbolic links when reading skill files or proposing a skill (DoD)` failed (`expected [ 'outside-link/secret.txt', 'SKILL.md' ] to deeply equal [ 'SKILL.md' ]`).
- Both failed (`2 failed`, `SABOTAGE_EXIT=1`); restored with `git checkout -- .` → `2 passed` (`11/11` in `skills.test.ts`), `git status --short` clean.

### Local checks
- Full `pnpm check` in `C:\dev\CooperationAI-wt\CA-39` (`eslint`, `prettier --check`, `tsc`, `vitest`, `build`, Playwright E2E `34/34`) — all green.

### Round 1 repair (`fix/skill-install-hardening`, commit `3e98837`)

Addressed every finding from Review round 1:
- `[important]` Exported `skillFolders` in `packages/core/src/skills/sources.ts` and added `never follows a symlinked skill folder in skillFolders or fetchRepoSkills (CA-39)` in `packages/core/src/skills/skills.test.ts`: creates a linked skill folder pointing outside the repo (POSIX `dir` symlink, or Windows `junction` fallback without Developer Mode, both reported as symbolic links by `lstatSync` and followed by `statSync`), verifies `skillFolders` skips it, and on POSIX / Developer Mode also verifies through a committed git repo in `fetchRepoSkills`.
- `[nit]` Tightened `COMMIT_SHA_RE` to full 40-hex `/^[0-9a-f]{40}$/i` and verified `rev-parse HEAD` equals `wantedCommit` before reading files in `packages/core/src/skills/sources.ts`.
- `[nit]` Updated `installProposal` in `packages/core/src/skills/catalog.ts` to refuse cleanly (`no saved proposal for <name> from <source>`) when no saved proposal exists, with a test in `skills.test.ts`.

**Sabotage proof (post-commit `3e98837`):**
Replaced `lstatSync(path).isDirectory()` with `statSync(path).isDirectory()` in `packages/core/src/skills/sources.ts:129` and ran:
```
pnpm exec vitest run packages/core/src/skills/skills.test.ts -t "never follows a symlinked skill folder"
```
Result (exit code 1):
```
FAIL  packages/core/src/skills/skills.test.ts > commit pinning and symlink safety (CA-39) > never follows a symlinked skill folder in skillFolders or fetchRepoSkills (CA-39)
AssertionError: expected [ …(2) ] to have a length of 1 but got 2
```
Restored with `git checkout -- .`, `git status --short` clean.

**Checks:** Full `pnpm check` (`eslint`, `prettier --check`, `tsc`, `vitest` 39/39 files / 962 tests, `build`, Playwright E2E `34/34` on `E2E_PORT=4339`) — exit code 0.

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (claude-code, claude)

Verdict: **repair** (one missing test). Reviewed `a911dd9` (`git diff main...HEAD`, 4 files). It merges into current `main` without conflicts. Commit pinning and the file-level link guard are right and proven:
- my sabotage of the "(link, not installed)" list (the `skippedLinks?.push` removed) → `never follows symbolic links…` fails;
- a probe of my own: a repository where a branch is named exactly like the previewed commit's sha and points at another commit. `fetchRepoSkills(…, { commit: A })` still returned A's files with `commit: A`. Git ignores a 40-hex ref name when given a full sha.

1. [important] **The folder-walk guard is not proven** (`sources.ts:129`, `lstatSync(path).isDirectory()` in `skillFolders`, a scope item). Sabotage: `lstatSync` → `statSync` there → `skills.test.ts` still **11/11 green**.
   - **Failure scenario:** a repository has `skills/evil` as a symbolic link to a folder outside the clone that holds a `SKILL.md` (on Linux/macOS any absolute path, e.g. a folder in the owner's home). With `statSync` the walk follows it, `hasRegularSkillMd` sees a regular `SKILL.md` there, and `readSkillFiles(<link>)` reads every regular file of the outside folder (its entries are not links). They would be previewed and installed.
   - The current test only links *inside* a skill folder (a file link and a junction), so it reaches `readSkillFiles` but never `skillFolders`.
   - Fix: a test with a **linked skill folder** in a committed repository (`ln -s`, POSIX; `it.skipIf` when links cannot be created, as the DoD allows), expecting the skill not to be listed. Plus the sabotage in the log.
   - I could not run this on Windows: creating a directory symlink fails with `EPERM` without Developer Mode. CI (Ubuntu) will run it.
2. [nit] `COMMIT_SHA_RE` accepts 7–40 hex digits. For a **short** sha, `git checkout <sha>` prefers a branch of that name, so a short pin can be shadowed. Proposals store the full sha, so this does not happen today. Accepting only 40 hex, and checking that `rev-parse HEAD` equals the wanted commit before reading files, would make it impossible.
3. [nit] `installProposal` without a saved proposal for `(source, name)` silently fetches the newest commit (`catalog.ts:373`). Refusing ("no proposal to install") or naming the commit in the result would keep "what you install is what you saw" true.

**Checks** (`C:\dev\CooperationAI-wt\CA-39`): `pnpm check` exit 0. That includes vitest 39 files / 960 tests, build, Playwright 34/34. `skills.test.ts` 11/11. Probes used temporary folders only.

## Review round 2 (claude-code, claude)

Verdict: **done**. Checked the answers in `3e98837`.

1. Folder-walk guard → **fixed and proven.** My sabotage `lstatSync` → `statSync` in `skillFolders` → `never follows a symlinked skill folder in skillFolders or fetchRepoSkills (CA-39)` fails (1 failed, 12 passed). It runs on Windows too, through the junction; restored, worktree clean.
2. Full 40-hex pin + HEAD check → **done.** Nit: the new `rev-parse HEAD === wantedCommit` check has no test (with it disabled, 13/13 still pass). It is defense in depth: with a full sha git cannot check out another commit, so it does not block.
3. Install without a saved proposal → **refused** (`no saved proposal for …`), with a test. The only other caller, `POST …/skills/install` from the page, always has a proposal, so nothing else is affected.

**Checks** (`C:\dev\CooperationAI-wt\CA-39`): `pnpm check` exit 0. That includes vitest 39 files / 962 tests, build, Playwright 34/34. `git merge-tree` with current `main`: no conflicts.
