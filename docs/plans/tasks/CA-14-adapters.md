---
id: CA-14
title: Agent adapters: Claude Code, Gemini CLI, Antigravity, Codex, OpenCode
area: MCP and agents
kind: task
parent:
origin: owner
status: done
assignee:
author: claude-code
author_family: claude
reviewer: antigravity
reviewer_family: gemini
depends_on: [CA-12, CA-13]
blocked_by: []
files: [packages/adapters/**]
estimate: 2d
branch: feat/agent-adapters
worktree: C:\dev\CooperationAI-wt\CA-14
round: 0
merged: 277616e
issue:
blocked_reason:
---

# CA-14 — Agent adapters: Claude Code, Gemini CLI, Antigravity, Codex, OpenCode

Plan: [00-main-plan.md](../00-main-plan.md) §8, §9.3. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

One adapter per tool that knows its files, folders, MCP config and how rules are loaded.

## Scope

- [x] Detection, default family, instruction file, project and user skill folders, MCP config writer per tool
- [x] Paths verified against each tool's official documentation (links in the log)
- [x] Optional Claude Code `SessionStart` hook with `coop board --mine --brief` — hook writer done with `coop board --mine <agent>`; `--brief` is a CLI flag → CA-26
- [x] Antigravity `.agents/rules/coop.md` copy of the short rules
- [x] `coop doctor`: what each adapter expects and what it found — `doctor()` / `formatDoctor()` in the adapters; the CLI command → CA-26 (the CLI is being rewritten by CA-24)

## Definition of done (besides the common one)

- Fixture tests per adapter (config merged, never overwritten)
- Manual check per installed tool in a fresh session: the agent names the number of rules in `.coop/AGENTS.md` (owner runs the desktop apps)

## Log (author)

Commits `5c1e7e2` (adapters), `32323b4` (plan §8 table), `312cf6a` (CA-26 in the plan graph) on `feat/agent-adapters` (base `ad20fe3`), worktree `C:\dev\CooperationAI-wt\CA-14`.

**Done** (`packages/adapters/src/`, depends on `@cooperationai/core`)
- `types.ts`, `adapters.ts` — one `AgentAdapter` per tool: id, label, default family (equal to core `KNOWN_TOOLS`, tested), commands, install paths per platform, user config folders, instruction files, `@` imports, project / user skill folders, MCP location (project files, user file, format, note), rules copy, session hook file, docs links. `ADAPTERS`, `adapterById`.
- `mcp-config.ts` — merges the `cooperationai` entry, never anything else: JSON `mcpServers` (Claude Code, Gemini CLI, Antigravity) and OpenCode `mcp.servers` (`type: local`, command array) keep every other key, its order, the indentation and CRLF; JSON with comments (JSONC) or the wrong shape is **refused, file untouched**. Codex `config.toml`: appends `[mcp_servers.cooperationai]` or replaces that table with its sub-tables, every other line byte for byte; an entry in another form (inline table, dotted keys) is refused. `hasMcpEntry`.
- `session-hook.ts` — Claude Code `SessionStart` hook (`{ hooks: [{ type: "command", command: "coop board --mine <agent>" }] }`) added next to the owner's hooks, once; ours is recognised by its command and updated in place.
- `rules-copy.ts` — Antigravity `.agents/rules/coop.md`: frontmatter `trigger: always_on` (Antigravity silently drops a rule without a valid trigger), the 7 rules of `NEVER_BREAK`, a pointer to the rules file (forward slashes, absolute in a worktree); a file without our marker is never rewritten.
- `write.ts` — `writeAgentConfigs(root, adapters, { server, rulesPath, sessionHook })`: MCP entry per tool, rules copy, optional hook; report of created / changed / skipped files plus `excludes` (only the files it created, never the owner's files it changed). Default server command `coop mcp` (CA-24).
- `detect.ts` — `detectAdapters()`: command on PATH (core `onPath`), else install folder (Antigravity `agy` and the `Antigravity.exe` app, OpenCode desktop, Claude Code native installer), else user config folder (`~/.claude`, `~/.codex`, `~/.config/opencode`, `~/.gemini/config` — not bare `~/.gemini`, which Gemini CLI and Antigravity share).
- `doctor.ts` — `doctor(root)`: rules file and its version, then per tool: installed (and how), instruction file pointing to the rules (missing / does not point / ok), MCP entry, user-level MCP entry (info), rules copy, session hook (optional), project skills; `formatDoctor()` text.

**Paths checked in the official docs (2026-11-29)** — differences from the plan's guesses in bold:
- Claude Code: `CLAUDE.md` with `@path` imports (relative to the importing file, 4 hops), skills `.claude/skills/<name>/SKILL.md` and `~/.claude/skills`, `.mcp.json` `mcpServers` (the owner approves project servers once; user servers in `~/.claude.json`), `SessionStart` hooks in `.claude/settings*.json`, plain stdout added to the context — https://code.claude.com/docs/en/memory, /skills, /mcp, /hooks, /settings
- Gemini CLI: `GEMINI.md` with `@file` imports, skills `.gemini/skills/` or `.agents/skills/` (on by default), `.gemini/settings.json` `mcpServers` — **every page says Gemini CLI was replaced by the Antigravity CLI on 2026-06-18** (shown as a note by `doctor`) — https://geminicli.com/docs/cli/gemini-md/, /cli/skills/, /tools/mcp-server/
- Antigravity: reads root `AGENTS.md` and `GEMINI.md`, rules in `.agents/rules/*.md` (frontmatter `trigger` required), skills `.agents/skills/`, **project MCP config `.agents/mcp_config.json`**, user `~/.gemini/config/mcp_config.json` (**not** `~/.gemini/antigravity/`), CLI command **`agy`** (Windows `%LOCALAPPDATA%\agy\bin`) — https://antigravity.google/docs/rules, /customization-discovery, /skills, /mcp, /getting-started
- Codex: `AGENTS.md`, skills **`.agents/skills/`** (not `.codex/skills`), `.codex/config.toml` `[mcp_servers.<name>]` — **read only in trusted projects** (shown as a note) — https://learn.chatgpt.com/docs/agent-configuration/agents-md, /build-skills, /extend/mcp (developers.openai.com/codex redirects there)
- OpenCode: `AGENTS.md`, `CLAUDE.md` fallback, skills `.opencode/skills/` (also reads `.claude/skills`, `.agents/skills`), `opencode.json(c)` with **`mcp.servers.<name>`** (`type: "local"`, `command` array; there is no `enabled` field) — https://opencode.ai/docs/rules, /skills, /mcp-servers, /config
- The plan's §8 table now has these paths.

**Outside `files`**: `pnpm-lock.yaml` (adapters → core), `docs/plans/00-main-plan.md` (§8 table, CA-26 in §15). New task **CA-26** (CLI: `coop doctor`, agent configs in `coop connect`, `--hook`, `board --brief`), added to CA-22's dependencies.

**Tests** (28, `adapters.test.ts`, temporary folders only): definitions agree with core families and cite https docs; documented paths; JSON merge keeps other keys / order / indentation, idempotent, updates only its own entry, keeps CRLF, refuses comments and wrong shapes; OpenCode shape; Codex append byte for byte, replace with sub-tables, refuse other forms; hook next to the owner's hooks, idempotent, renamed agent updated in place; **per adapter (5×2)**: created in an empty project then nothing changes on a second run, merged into the owner's config with their server kept and nothing excluded; commented `opencode.jsonc` and a foreign rules file untouched; rules copy always-on with all 7 rules and the absolute path; hook only when asked; detection by command / install folder / config folder (Windows and Linux); doctor on a bare project, all ✔ after core `writeRulesFile` + `writeRootFiles` + `writeAgentConfigs`, and an owner's `AGENTS.md` without pointer flagged.

**Sabotage** (after the commit, each restored with `git checkout`, tree clean afterwards)
1. Other MCP servers dropped → 11 failed (JSON merge tests and the per-adapter merges).
2. JSON with comments overwritten → `refuses JSON with comments…`, `leaves a commented OpenCode config…` (2 failed). (A first version of this sabotage still returned the refusal and passed — rewritten so the file really gets overwritten.)
3. Codex config replaced instead of appended to → 2 failed incl. `writeAgentConfigs — codex > merges into the owner's config`.
4. Codex sub-tables left behind → `replaces its own table with sub-tables…`.
5. Foreign rules file overwritten → `leaves … a foreign rules file byte for byte`.
6. Session hook not idempotent → `adds SessionStart … once…`.
7. Changed owner files added to the git excludes → 5 failed (`… nothing is excluded` per adapter).
8. Doctor trusts any instruction file → `flags an owner's AGENTS.md that does not point to the rules`.
9. Config folders ignored → `finds desktop apps without a command…`.

**Looked at on this machine** (read only): `detectAdapters()` → Claude Code (config folder `~/.claude`; it runs here in the desktop app, no `claude` on PATH — the first version said "not found", hence the install / config folder detection), Antigravity (`AppData/Local/Programs/antigravity/Antigravity.exe`), OpenCode (desktop app). `doctor('C:/dev/CooperationAI')` lists, as expected for a repository not connected yet (CA-21), no rules file and instruction files that do not point to `.coop/AGENTS.md`.

**Checks**: `pnpm check` green (lint ✔ format ✔ typecheck ✔ test 607/607 ✔ build ✔ e2e 13/13 ✔); fresh clone of `5c1e7e2` + `pnpm install --frozen-lockfile` (separate store — the shared one is still damaged) + `pnpm check` → exit 0.

**Not done / not checked**: the DoD's manual check per tool in a fresh session (the agent names the number of rules) needs the owner and the desktop apps, and the files are only written once CA-26 calls `writeAgentConfigs` from `coop connect`; until then a test project can be prepared with `writeAgentConfigs` directly. Not checked: whether Antigravity and OpenCode desktop pick up the project MCP file without a restart; Codex trust prompt.

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (antigravity, gemini)

Reviewed `5c1e7e2`, `32323b4`, `312cf6a` (`git diff main...HEAD`, 13 files). Very clean, thorough implementation of all five adapters (`claude-code`, `gemini-cli`, `antigravity`, `codex`, `opencode`) with paths verified against official documentation, safe non-destructive JSON/TOML config merging (refusing comments/JSONC and unknown TOML forms without touching files), Antigravity `always_on` rules copy, optional Claude Code `SessionStart` hook, desktop/CLI detection, and `doctor()`/`formatDoctor()`. Splitting CLI wiring into `CA-26` to avoid overlapping `CA-24` is sensible. No blocking findings; two minor nits:

1. [nit] `packages/adapters/src/mcp-config.ts:156` — `hasMcpEntry` for `codex-toml` only checks `l.trim() === '[mcp_servers.cooperationai]'`, so if a user defines the server using dotted keys (`mcp_servers.cooperationai.command = ...`), `mergeCodexToml` refuses to overwrite it while `doctor()` reports it as `missing`.
2. [nit] `packages/adapters/src/session-hook.ts:58` — `write()` hardcodes 2-space indentation (`JSON.stringify(root, null, 2)`) instead of preserving the existing file's indentation like `mcp-config.ts:20` (`indentOf`).

Checks (in `C:\dev\CooperationAI-wt\CA-14`):
- `pnpm check` passed (lint ✔, format:check ✔, typecheck ✔, vitest 607/607 across 26 files ✔, build 6/6 ✔, Playwright e2e 13/13 ✔).
- Sabotages repeated and restored (`git checkout -- .`, `git status --short` clean):
  1. Dropped sub-table detection in `packages/adapters/src/mcp-config.ts:108` → `adapters.test.ts > Codex config.toml > replaces its own table with sub-tables, leaving the tables around it` failed.
  2. Added modified owner files to `report.excludes` in `packages/adapters/src/write.ts:50` → all 5 per-adapter merge tests failed (`expected [...] to not include ...`).
- Not checked: live fresh sessions of each desktop/CLI tool (deferred to owner/CA-26 as noted in author log), separate fresh `git clone`, Linux/macOS runtime.

Verdict: **done**.
