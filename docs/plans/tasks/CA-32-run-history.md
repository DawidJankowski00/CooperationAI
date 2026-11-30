---
id: CA-32
title: Phase 2: run history and metrics
area: Phase 2 — automation
kind: task
parent:
origin: owner
status: review
assignee:
author: claude-code
author_family: claude
reviewer:
reviewer_family:
depends_on: [CA-30]
blocked_by: []
files: [packages/server/src/runs/**, packages/web/src/runs/**]
estimate: 1d
branch: feat/run-history
worktree: C:\dev\CooperationAI-wt\CA-32
round: 0
merged:
issue:
blocked_reason:
---

# CA-32 — Phase 2: run history and metrics

Plan: [00-main-plan.md](../00-main-plan.md) §13. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

See how long each agent took, how often reviews sent work back, and tokens when reported.

## Scope

- [x] Run list per task and per agent
- [x] Duration, result, review rounds, tokens if the tool reports them

## Definition of done (besides the common one)

- Numbers checked on fixture runs

## Log (author)

Branch \`feat/run-history\`, worktree \`C:\dev\CooperationAI-wt\CA-32\`, base \`fb00b3e\`.

### What was done
- **\`packages/server/src/runs/history.ts\`** (pure, new):
  - \`parseRunTokens(log)\`, \`runDurationMs(record, now)\`, \`buildRunHistory(records, tasks, readLog, now)\`;
  - the result lists runs newest first, each with \`durationMs\` and \`tokens\`, and totals \`byAgent\` and \`byTask\`. A total has runs, succeeded, failed, stopped, running, the total and average time of finished runs, and summed tokens. A task total also has \`reviewRounds\`, the task's \`round\`, i.e. how often a review sent it back.
- **\`RunManager.history()\`** and **\`GET /api/v1/projects/:id/runs/history\`**: tasks come from the project state. A record whose id is not a plain run id (\`^[a-z0-9-]+$\`) is left out, so a log is read only from \`.coop/runs/<id>.log\`.
- **Found along the way** (\`listRuns\`, CA-30 code in this task's \`files\`): a run file without \`startedAt\` made \`GET /runs\` fail with 500, because the sort calls \`startedAt.localeCompare\`. Records without \`id\`/\`startedAt\`/\`taskId\`/\`agentId\` strings are now skipped.
- **Web**:
  - \`packages/web/src/runs/RunsPage.tsx\` at \`/p/:id/runs\`, with "Runs" in the navigation: tables By agent, By task (with review rounds) and All runs (start, task link, agent, role, result, time, tokens). The page refreshes on live events.
  - API contract, client and mock (example history for the example project); PL/EN texts; table styles. \`about.spec.ts\` keyboard order gets the new link.

### Tokens: only documented shapes (docs read 2026-11-30)
No tool prints a token count in plain text. Tokens come only from:
- Claude Code \`--output-format json|stream-json\`: the \`{"type":"result","usage":{input_tokens,output_tokens}}\` object, last one wins (https://code.claude.com/docs/en/headless, https://code.claude.com/docs/en/agent-sdk/cost-tracking);
- Codex \`exec --json\`: \`{"type":"turn.completed","usage":{…}}\` events, summed (https://developers.openai.com/codex/noninteractive).

Gemini documents only an unspecified \`stats\` object, so it is not read. The page says which flag to add in the CLI run settings to get tokens. Nothing else in the log is trusted: negative or non-integer values, other event types and malformed lines are ignored.

### Fixture checks (DoD)
- \`history.test.ts\`, 6 fixture runs on 3 tasks: Claude 60 s + 90 s + 20 s and one running; Codex 30 s failed and 10 s stopped; one run of a deleted task file. Checked: order; per agent claude-code 4 runs, 3 succeeded, 1 running, 170 000 ms total, 56 667 ms average, tokens 1200/340; codex 2 runs, 1 failed, 1 stopped, 40 000 ms, tokens 25000/200 summed over two turns. Per task CA-01 3 runs, review rounds 2, 180 000 ms, tokens 26200/540; CA-02 the running run is not counted in time; CA-09 has \`title\`/\`reviewRounds\` null.
- \`server.test.ts\` \`Run history endpoint (CA-32)\`: fixture \`.coop/runs/*.json\` + \`.log\` in the temporary project. Durations 120 000 / 40 000 ms, tokens from the log, review rounds 2 from the task file, 404 for an unknown project. A record with id \`../../outside\` is left out, and the \`outside.log\` it points to is never counted. A record without \`startedAt\` is skipped, and \`GET /runs\` stays 200.
- e2e \`runs.spec.ts\` (example data): totals "17 min 30 s", average "8 min 45 s", "1,200 in / 340 out", review rounds 1, task link; Polish texts and number format; an empty project says how to start a run.

### Sabotage proofs (each restored, \`cmp\` identical)
1. Tokens from any event type, not just \`result\` → \`reports no tokens for plain text, other events…\` fails.
2. Running runs counted in time → \`lists runs newest first and totals…\` fails.
3. \`reviewRounds\` not from the task → the history test and the endpoint test fail.
4. The run-id check in \`history()\` removed → the endpoint test fails (the outside log counted).
5. The \`startedAt\` check in \`listRuns\` removed → endpoint test fails with \`expected 500 to be 200\`. My first fixture also lacked \`agentId\` and did not catch it; fixed so that only \`startedAt\` is missing.
6. \`formatDuration\` dropping the seconds → e2e fails on \`17 min 30 s\`.

### Local checks
\`pnpm check\` in the worktree: exit 0. lint ✔, format ✔, typecheck ✔, vitest 41 files / 998 tests ✔, build ✔, Playwright 37/37 in 21.2 s.

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
