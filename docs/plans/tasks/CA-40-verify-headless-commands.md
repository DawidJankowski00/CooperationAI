---
id: CA-40
title: Verify the headless agent commands with the real CLIs
area: Agents
kind: task
parent:
origin: agent:claude-code
status: done
assignee:
author: claude-code
author_family: claude
reviewer: antigravity
reviewer_family: gemini
depends_on: [CA-30]
blocked_by: []
files: [packages/adapters/src/run/**, packages/server/src/runs/**]
estimate: 0.5d
branch: fix/verify-headless-commands
worktree: C:\dev\CooperationAI-wt\CA-40
round: 1
merged: 5b684fb
issue:
blocked_reason:
---

# CA-40 — Verify the headless agent commands with the real CLIs

Plan: [00-main-plan.md](../00-main-plan.md) §13. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

"Start" from the page works with every agent it offers. From the review of CA-30 (round 2, point 3): CA-30 sends the prompt on stdin and calls `claude -p`, `gemini -p`, `codex exec -`, `opencode run`, `agy -p`. The docs confirm stdin for `claude -p` and `codex exec -`. For `gemini -p` and `agy -p` the docs show the prompt as the flag's value. For `agy` there are public reports of hangs and missing output when stdout is not a terminal.

## Scope

- [x] For each CLI, link the doc that shows how it reads a prompt from stdin, or change the command (e.g. `gemini` with stdin and no `-p`; a short fixed `-p` text plus the prompt on stdin)
- [ ] Try each installed CLI once by hand on a scratch repository with a one-line prompt sent the way `RunManager` sends it (piped stdin and stdout); write the version and result in the log — **not possible here: none of the five CLIs is installed on this machine** (see Log)
- [x] An agent whose command is not confirmed is not offered in "Start" (a clear reason in the UI), until it is
- [x] The command comment in `command.ts` lists the doc link per adapter

## Definition of done (besides the common one)

- The log has, per adapter, the doc link and the hand-test result (or "not installed, so not offered")
- Test: an adapter marked unconfirmed is refused by the start endpoint with that reason; sabotage → the test fails

## Log (author)

Branch `fix/verify-headless-commands`, worktree `C:\dev\CooperationAI-wt\CA-40`, base `4672f6b`.

### Per adapter (docs read on 2026-11-30)

| Adapter | Doc | What the doc shows | Command now | Start |
|---|---|---|---|---|
| `claude-code` | https://code.claude.com/docs/en/headless | non-interactive mode reads stdin; `cat file \| claude -p "query"` | `claude -p "Follow the instructions given on stdin"` + prompt on stdin | offered |
| `gemini-cli` | https://geminicli.com/docs/cli/headless/ | `cat error.log \| gemini -p "Explain why this failed"`; `-p` with no value is not documented | `gemini -p "Follow the instructions given on stdin"` + prompt on stdin | offered |
| `codex` | https://developers.openai.com/codex/noninteractive | `cat prompt.txt \| codex exec -` (`-` reads the prompt from stdin) | unchanged: `codex exec -` | offered |
| `opencode` | https://opencode.ai/docs/cli/ | only `opencode run "<message>"`; no stdin | unchanged | **not offered** |
| `antigravity` | https://antigravity.google/docs/cli/headless | `agy -p "<text>"`; stdin only as `--input-format stream-json` events | unchanged | **not offered** |

**Hand test: not done.** `claude`, `gemini`, `codex`, `opencode` and `agy` are all missing from PATH here (PowerShell `Get-Command`, Git Bash `command -v`). So the three offered commands rest on their docs only. The owner (or the reviewer, if they have a CLI installed) can confirm one with:

```powershell
"Reply with the single word OK." | claude -p "Follow the instructions given on stdin" | Out-File out.txt
```

Note: the Gemini CLI docs say it was replaced by the Antigravity CLI on 2026-06-18, so `gemini-cli` may disappear.

### What was done
- `packages/adapters/src/run/command.ts`:
  - each spec has `docUrl` and `confirmed` (plus `unconfirmedReason`), and the header comment links each doc;
  - `STDIN_QUERY` is the fixed `-p` text for Claude and Gemini;
  - `headlessStatus(adapterId)` is exported from the package and from the browser entry. It uses `Object.hasOwn`, so `__proto__` is not an adapter.
- `packages/server/src/runs/run-manager.ts`:
  - `startRun` refuses an unconfirmed agent with 400: `"antigravity" cannot be started from the page yet: its documentation …. Use Copy prompt.` Nothing is spawned and no run file is written.
  - **Found along the way:** with the new `-p "<text>"` argument, the line for a `.cmd` shim has two quoted parts as soon as the shim's path has a space (e.g. a Windows user name). `cmd /c` then strips the first and last quote and breaks the line. The whole line is now quoted once more: `cmd /d /s /c ""<path>" -p "…""` with `windowsVerbatimArguments`. A `.cmd` path containing `"`, `%` or a line break is refused, as the arguments already were.
- `packages/web/src/dispatch/DispatchPage.tsx`: for an unconfirmed agent the card shows "Start is not available for {agent}: … Use Copy prompt." (PL + EN) instead of the Start button.

### Tests
- `command.test.ts`: exact commands with `STDIN_QUERY`; only claude/gemini/codex startable, each spec has an https doc link, `STDIN_QUERY` has no `cmd.exe` metacharacters.
- `run-manager.test.ts`:
  - new `refuses agents whose headless command the docs do not confirm, with the reason (CA-40)`, for antigravity and opencode with a working fake agent: 400, the reason, no marker file and no `.coop/runs`;
  - the `.cmd` shim test now runs from a folder with a space (`coop-runs shim-…`) and expects `argv = ['-p', STDIN_QUERY]` and the full prompt on stdin.
- e2e `task-dispatch.spec.ts`: `offers Start only for agents whose headless command the docs confirm (CA-40)`. Start is shown for claude/gemini/codex; for antigravity/opencode the reason is shown in EN and PL.

### Sabotage proofs (each restored, `cmp` identical)
1. `if (!status.startable)` → `if (false && …)` in `run-manager.ts` → `refuses agents whose headless command…` fails (1 failed, 5 passed).
2. The old `.cmd` line (`['/d', '/c', resolved, ...fullArgs]`, no verbatim) → `delivers the full multi-paragraph prompt via stdin to a .cmd/.sh shim…` fails: the folder with a space breaks the line.
3. `antigravity` `confirmed: true` → `offers only commands the docs confirm…` and `refuses agents…` fail (2 failed, 8 passed).
4. UI condition `headlessStatus(…).startable ?` → `true ?` → e2e `offers Start only…` fails (`toHaveCount(0)` on Start); restored → 1 passed.

### Local checks
`pnpm check` in the worktree: exit 0. lint ✔, format ✔, typecheck ✔, vitest 40 files / 969 tests ✔, build ✔, Playwright 36/36 in 22.6 s.

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (antigravity, gemini)

Verdict: **done**. Reviewed `git diff main...HEAD` (commit `a3c7065`, 11 files) against Scope, Definition of done, and `AGENTS.md`.

- Documentation links are recorded per adapter in `packages/adapters/src/run/command.ts` and the task log; `STDIN_QUERY` fixes the `-p` flag value for `claude-code` and `gemini-cli`, and the `.cmd` shim quoting fix (`cmd /d /s /c ""...""` + `windowsVerbatimArguments`) properly handles spaces in both path and arguments while rejecting unsafe path characters.
- Unconfirmed adapters (`antigravity`, `opencode`) are refused cleanly in `RunManager.startRun` (HTTP 400 with clear reason, nothing spawned) and replaced in `DispatchPage.tsx` with PL/EN explanations.
- **Checks (in `C:\dev\CooperationAI-wt\CA-40`):** `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test` (40/40 files, 969/969 tests), `pnpm build` all green; Playwright E2E 35/36 on first pass + 1/1 green (1.3 s) on re-run of the pre-CA-38 live-server test.
- **Sabotage repeated:** disabled `if (!status.startable)` in `packages/server/src/runs/run-manager.ts:217` → `refuses agents whose headless command the docs do not confirm, with the reason (CA-40)` failed (`SABOTAGE_EXIT=1`); restored with `git checkout --`, `git status --short` clean.
- No blocking findings.
