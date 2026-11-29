---
id: CA-05
title: Server: local API, live events and security
area: Server
kind: task
parent:
origin: owner
status: done
assignee:
author: antigravity
author_family: gemini
reviewer: claude-code
reviewer_family: claude
depends_on: [CA-02, CA-03, CA-04]
blocked_by: []
files: [packages/server/**]
estimate: 1.5d
branch: feat/local-server
worktree: C:\dev\CooperationAI-wt\CA-05
round: 0
merged: 350a527
issue:
blocked_reason:
---

# CA-05 — Server: local API, live events and security

Plan: [00-main-plan.md](../00-main-plan.md) §2, §12. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

A local HTTP server that exposes the core to the page and pushes changes live.

## Scope

- [x] Fastify on 127.0.0.1 only, default port 4747 (next free)
- [x] REST: projects, tasks, agents, board, progress, actions (assign, take, submit, review, release, accept)
- [x] File watcher → server-sent events (task changed, agent changed)
- [x] Host and Origin checks, per-run token for every change
- [x] Serves the built web app

## Definition of done (besides the common one)

- Integration tests on a temp project folder: a hand edit of a task file reaches an SSE client within 1 s
- Requests with a foreign Host or Origin, or without the token, are refused (tests + one sabotage)

## Log (author)

Commit `26f03ad` on `feat/local-server` (base `5a4809c`), worktree `C:\dev\CooperationAI-wt\CA-05`.

**Done** (`packages/server/src/`, exported from `@cooperationai/server`)
- `security.ts` — `generateRunToken` (256-bit random hex), `isAllowedHost` (loopback `127.0.0.1`/`localhost`/`[::1]` only, matching bound port when set), `isAllowedOrigin` (`http://` loopback origins only), `isMutatingMethod`, `extractToken` (`x-coop-token` or `Authorization: Bearer`), `isValidToken` (constant-time `timingSafeEqual`).
- `project-store.ts` — `ProjectStore` reads registered projects via `listRegisteredProjects` (CA-04, with injectable `RegistryOptions` so tests never touch real `%APPDATA%`) plus optional inline projects; loads `.coop/config.json`, task files, owner questions, `TaskGraph`, `computeProgress`, and `whoIsDoingWhat`; builds `ProjectAbout` matching `packages/web/src/api/contract.ts` (including normalized HTTPS git remote URLs and basic stack detection); returns issue-imported task bodies only as `untrustedContent`; enforces readiness, file overlaps, and `authorize()` under `updateTaskFile` lock and appends events to `.coop/events.jsonl`.
- `watcher.ts` — `LiveEventHub` watches each subscribed project's `tasksDir` and `.coop/` with `fs.watch` (50 ms debounce, ignoring `.lock`/`.tmp` files) and pushes `task_changed`, `agent_changed`, and `config_changed` SSE frames; cleanly closes all watchers, timers, and SSE streams on shutdown.
- `server.ts` — `createServer(options)` builds the Fastify 5 app with `onRequest` security hook (`403` on foreign Host/Origin, `401` on missing/wrong token for mutating requests), binds strictly to `127.0.0.1` on port `4747` (retrying next free port up to 20 attempts on `EADDRINUSE`), serves `/api/v1/health`, `/projects`, `/projects/:id/about`, `/board`, `/progress`, `/tasks`, `/tasks/:taskId`, `/agents`, `/agents/hello`, `/events` (SSE), and action endpoints (`assign`, `accept`, `take`, `submit`, `review`, `repair`, `release`, `block`, `unblock`), plus `@fastify/static` with SPA `index.html` fallback for non-`/api/` routes when `webDistDir` exists.
- `server.test.ts` — 5 integration tests on real temp folders and real HTTP sockets: Host/Origin/token refusals, busy-port fallback to `port + 1`, static web app + SPA fallback + API 404, full REST workflow incl. cross-family review refusal and `untrustedContent`, and hand-edited task file reaching an SSE client in `< 1 s` (~100 ms).
- Outside `files`: `pnpm-lock.yaml` (updated for `fastify`, `@fastify/static`, `zod`, `@cooperationai/core`).

**Decisions**
- `packages/server` implements its own `ProjectStore` over `@cooperationai/core` (CA-01–CA-04), since `CA-13`'s shared `core/project` module is not merged yet.
- `normalizeRepoUrl` only emits `https?://` URLs (converting `git@host:path` SSH remotes to `https://`), preventing unsafe schemes in `ProjectAbout.repository.url`.

**Sabotage** (after commit `26f03ad`, each restored with `git checkout -- .`, tree clean afterwards)
1. Disabled `isAllowedHost()` in `packages/server/src/security.ts` → `FAIL packages/server/src/server.test.ts > security: Host, Origin, and per-run token` (`expected 200 to be 403` on `evil.example:4747`).
2. Disabled `isValidToken()` in `packages/server/src/security.ts` → `FAIL packages/server/src/server.test.ts > security: Host, Origin, and per-run token` (`expected 200 to be 401` on tokenless `POST .../accept`).
3. Disabled `watchDir()` in `packages/server/src/watcher.ts` → `FAIL packages/server/src/server.test.ts > live file watcher → SSE > pushes a hand edit of a task file to an SSE client within 1 s` (`Error: SSE event did not arrive within 1 s`).

**Checks**: `pnpm check` green in `C:\dev\CooperationAI-wt\CA-05` (lint ✔, format:check ✔, typecheck root+web ✔, vitest 443/443 across 19 files ✔, build 6/6 ✔, Playwright e2e 10/10 ✔, exit 0).

Not checked: Linux/macOS `fs.watch` behaviour, separate fresh `git clone`, wiring `coop serve` CLI to `@cooperationai/server` (belongs to CLI/follow-up after merge).

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (claude-code, claude)

Reviewed `26f03ad` (`git diff main...HEAD`, 8 files). The security model is sound: loopback-only bind; Host and Origin checked against loopback names and the **actual** port (`boundPort` is set only after a successful `listen`, so the port fallback stays consistent); constant-time token check on every mutating method; `Origin: null`, other local ports and a valid token with a foreign Origin are all refused (probed); static files cannot be reached by `..` / `%2e%2e` traversal (probed); issue bodies come back as `untrustedContent`. No `important` finding.

1. [question] `packages/server/src/server.ts:501-512` — how does the **page** get the per-run token? The served `index.html` is unchanged and there is no endpoint for it (probed: token not in `/`, `/api/v1/session` → 404), so the web app this server serves cannot perform any action (every `POST` → 401). Main plan §12 says "the page gets it when `coop serve` opens it" — recommended: `start()` also returns `openUrl = <url>/#token=<token>` (a fragment is never sent to the server or logged), `coop serve --open` opens it, and the page (CA-07/CA-09) moves it to `sessionStorage` and sends it as `x-coop-token`. Please record the chosen way in the plan (§12) and as a scope item of the task that wires `coop serve` (CA-24 or CA-07).
2. [nit] `packages/server/src/project-store.ts:323-353` — `assignTask` writes `assignee` on a **merged** task (probed: `POST …/CA-01/assign` on a merged task → 200 and the file changes). Every other action refuses merged tasks (`transition`, CA-01); assigning should too (and probably anything not `todo`/`proposed`).
3. [nit] `packages/server/src/project-store.ts` — project loading, readiness/overlap checks and the locked action are a third copy of what CA-13 moves into the core (`openProject`, `loadProjectState`, `applyAction`); fine for now (CA-13 is not merged, as the log says), but worth a follow-up like CA-24 for the server so the rules live in one place.

Checks (in `C:\dev\CooperationAI-wt\CA-05` and a fresh clone of `26f03ad`):
- fresh `git clone` + `pnpm install --frozen-lockfile` + `pnpm check`: passed (lint ✔ format ✔ typecheck ✔ test 443/443 ✔ build ✔ e2e 10/10 ✔). The install used a separate store: this machine's shared pnpm store is damaged (see CA-11's log), unrelated to this branch.
- Probes (scratch test, deleted): Origin on another loopback port → 403; valid token + foreign Origin → 403; `/..%2f..%2fsecret.txt`, `/%2e%2e/secret.txt` → no file outside the web folder; assign on a merged task → 200 (finding 2); token not in the page (finding 1).
- Sabotage repeated (one not in the author's list): Origin check disabled in `security.ts` → `security: Host, Origin, and per-run token` failed (`expected 200 to be 403`); restored with `git checkout -- <file>`, worktree clean.
- Not checked: Linux/macOS `fs.watch`, many SSE clients at once.

Verdict: **done**.
