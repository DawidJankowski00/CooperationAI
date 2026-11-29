---
id: CA-05
title: Server: local API, live events and security
area: Server
kind: task
parent:
origin: owner
status: todo
assignee:
author:
author_family:
reviewer:
reviewer_family:
depends_on: [CA-02, CA-03, CA-04]
blocked_by: []
files: [packages/server/**]
estimate: 1.5d
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# CA-05 — Server: local API, live events and security

Plan: [00-main-plan.md](../00-main-plan.md) §2, §12. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

A local HTTP server that exposes the core to the page and pushes changes live.

## Scope

- [ ] Fastify on 127.0.0.1 only, default port 4747 (next free)
- [ ] REST: projects, tasks, agents, board, progress, actions (assign, take, submit, review, release, accept)
- [ ] File watcher → server-sent events (task changed, agent changed)
- [ ] Host and Origin checks, per-run token for every change
- [ ] Serves the built web app

## Definition of done (besides the common one)

- Integration tests on a temp project folder: a hand edit of a task file reaches an SSE client within 1 s
- Requests with a foreign Host or Origin, or without the token, are refused (tests + one sabotage)

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
