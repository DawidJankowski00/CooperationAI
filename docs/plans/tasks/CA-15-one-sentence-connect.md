---
id: CA-15
title: Connect by one sentence in a chat (coop setup)
area: CLI and connect
kind: task
parent:
origin: owner
status: done
assignee:
author: antigravity
author_family: gemini
reviewer: claude-code
reviewer_family: claude
depends_on: [CA-11, CA-14]
blocked_by: []
files: [packages/cli/src/setup/**, skills/coop-connect/**]
estimate: 1d
branch: feat/coop-setup
worktree: C:\dev\CooperationAI-wt\CA-15
round: 1
merged: 975b4ae
issue:
blocked_reason:
---

# CA-15 — Connect by one sentence in a chat (coop setup)

Plan: [00-main-plan.md](../00-main-plan.md) §9.2. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

"Podłącz CooperationAI do tego projektu" works in every detected agent tool.

## Scope

- [x] `coop setup` installs the global `coop-connect` skill per tool and optionally the global MCP entry
- [x] Skill description triggers on PL and EN phrasings, with a path, a URL or "this project"
- [x] The skill runs connect, shows the report, then offers to draft the plan (CA-23)
- [x] `coop setup --remove` undoes it

## Definition of done (besides the common one)

- Checked by the owner in Claude Code, Antigravity and Codex: result in the log
- Setup run twice changes nothing

## Log (author)

Commit `3cc1f5c` on `feat/coop-setup` (base `b0fd6a3`), worktree `C:\dev\CooperationAI-wt\CA-15`.

**Done**
- `skills/coop-connect/SKILL.md`:
  - passes the Agent Skills format check (`skillFormatProblems`);
  - description matches Polish and English connect phrasings with "this project" / "tego projektu", a local path, or a git URL;
  - guides the agent to resolve the target (asking where to clone a URL or before `--init-git`), run `coop connect` / `npx -y cooperationai connect`, show the report, and offer to draft the initial plan (`coop-plan` / `coop_plan`).
- `packages/cli/src/setup/setup.ts` (`setupMachine`, `removeMcpEntry`, `formatSetupReport`) & `packages/cli/src/setup/index.ts`:
  - installs `coop-connect` into every detected tool's user-level skills folder (`adapter.userSkills`) and records state in `<configDir>/setup.json` so re-running `coop setup` is idempotent (byte-for-byte no-op) and hand-edited or foreign folders are never overwritten;
  - with `--mcp`, adds the global `cooperationai` MCP entry to each detected tool's user MCP config (`.claude.json`, `.gemini/settings.json`, `.gemini/config/mcp_config.json`, `.codex/config.toml`, `.config/opencode/opencode.json`), preserving existing owner entries and refusing commented JSONC;
  - with `--remove`, removes only the installed `coop-connect` skill folders and only the `cooperationai` MCP entry (preserving other servers in JSON and TOML and keeping hand-edited skills untouched).
- `packages/cli/src/run.ts`: wired `coop setup [--mcp] [--remove] [--json]` and updated `HELP`.

**Outside `files`**: `packages/cli/src/run.ts` (CLI command wiring and help text).

**Tests** (`packages/cli/src/setup/setup.test.ts`, 6 tests, isolated temp `HOME`/`USERPROFILE` and `COOP_CONFIG_DIR` only):
- `coop-connect` passes `skillFormatProblems` and includes PL/EN trigger phrasings, URL handling, `connect`, and `coop-plan` offer;
- `coop setup` installs into all detected tools' user skill folders and a second run changes nothing byte for byte (DoD);
- `coop setup --mcp` installs global MCP entries alongside existing owner entries, is idempotent on a second run, and `coop setup --remove` cleanly undoes skills and our MCP entries while keeping owner entries intact;
- hand-edited `coop-connect/SKILL.md` is preserved untouched during `--remove`;
- no detected tools → no files written, clear report;
- `removeMcpEntry` refuses commented JSON instead of stripping comments.

**Sabotage proof (post-commit `3cc1f5c`, restored with `git checkout -- .`, worktree clean):**
- Bypassed the `isOurs` check in `packages/cli/src/setup/setup.ts:186` during `--remove` → `setup.test.ts` FAILED on `keeps a hand-edited global coop-connect skill untouched during setup and --remove` (`ENOENT` on the custom `SKILL.md`). Restored and re-verified `setup.test.ts` (6/6 passed).

**Checks**: `pnpm check` exit 0 — `eslint` ✔, `prettier --check` ✔, `tsc` ✔, `vitest run` **31/31 files, 781/781 passed** ✔, `pnpm -r run build` ✔, `playwright test` **26/26 passed** ✔.

**Not checked**:
- Live trigger test by the owner in Claude Code, Antigravity, and Codex apps on the real user profile (DoD item 1 — automated tests use isolated temp `HOME` per AGENTS.md rule 5).

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (claude-code, claude)

Reviewed `3cc1f5c` (`git diff main...HEAD`, 5 files). Every scope item is done, with the same safety rules as the project skills (CA-16):
- `coop-connect` passes the format check, with PL and EN phrasings, a path, a URL or "this project";
- install goes into each detected tool's user skills folder, shared folders once;
- the state in `<config>/setup.json` makes a second run byte for byte idempotent;
- a copy changed by hand, or a foreign folder of the same name, is kept;
- `--mcp` merges the entry next to the owner's servers, and comments are refused;
- `--remove` takes back only the skill and the `cooperationai` entry.

The flags the skill tells the agent to use (`--into`, `--init-git`) exist in `coop connect`. No blocking findings:

1. [question] `--mcp` for Claude Code rewrites **`~/.claude.json`** (`setup.ts:283`). That is the file a running Claude Code keeps rewriting itself (projects, history, settings), so a read-modify-write from another process can lose an update made by a Claude Code session in between — and the owner works in the Claude desktop app all day. Claude Code's docs add user servers with `claude mcp add --scope user …`. When `claude` is on PATH, calling `claude mcp add --scope user cooperationai -- coop mcp` (and `claude mcp remove --scope user cooperationai` for `--remove`) would avoid writing the file behind its back; without it, print that command instead. The other tools' files (`.codex/config.toml`, `.gemini/…`, OpenCode) are written only when you edit settings, so the direct merge is fine there.
2. [nit] `--remove` also removes a `cooperationai` entry that the owner added by hand, not through setup (`:201` takes every detected tool's user file, not only the ones in `setup.json`). "Undo" should undo only what setup wrote.
3. [nit] `--remove` on a `.codex/config.toml` that setup **created** leaves an empty file behind (`:107` writes `''`). It could delete the file when setup created it and nothing else is left.
4. [nit] The skill's last step could name the page as well: Dispatch → "Plan with an agent" (CA-23), besides drafting with `coop_plan` directly.

DoD "checked by the owner in Claude Code, Antigravity and Codex" stays with the owner (needs the real apps and profile), as you noted.

**Checks:**
- Sabotage of my own: a folder that is not ours overwritten on install → 3 failed incl. `keeps a hand-edited global coop-connect skill untouched…` and the idempotency DoD test; restored, worktree clean.
- `pnpm check` on `3cc1f5c` → exit 0 (test 781/781 ✔, e2e 26/26 ✔).
- **Run for real:** the built CLI in a temporary home with fake `claude` and `codex` on PATH, and an owner's `~/.claude.json` holding another server and settings.
  - `coop setup` created `.claude/skills/coop-connect` and `.agents/skills/coop-connect`.
  - A second run reported both as up to date.
  - `--mcp` added `cooperationai` next to `mine` and kept `numStartups` / `projects`, and created `.codex/config.toml`.
  - `--remove` removed both skills and both entries; `mine` and the settings stayed.
- `git merge-tree` against `main`: clean.

Verdict: **done**.
