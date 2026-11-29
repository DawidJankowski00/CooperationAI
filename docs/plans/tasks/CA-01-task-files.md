---
id: CA-01
title: Core: task file format, schema and state machine
area: Core
kind: task
parent:
origin: owner
status: todo
assignee:
author:
author_family:
reviewer:
reviewer_family:
depends_on: [CA-00]
blocked_by: []
files: [packages/core/src/tasks/**]
estimate: 1d
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# CA-01 — Core: task file format, schema and state machine

Plan: [00-main-plan.md](../00-main-plan.md) §4.1–4.3. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

Read and write task files (YAML front matter + Markdown body) losslessly, validate them and allow only the transitions of §4.2.

## Scope

- [ ] Parser/writer that keeps the body and the order and comments of unknown keys untouched
- [ ] zod schema of the front matter incl. `kind`, `parent`, `origin`, `proposed`
- [ ] State machine: allowed transitions and the role that may do each (owner, author, reviewer)
- [ ] Invalid files are reported with file, line and reason, never thrown away
- [ ] Atomic write (temp file + rename) and a per-file lock

## Definition of done (besides the common one)

- Round-trip test on the 40 `LE-*.md` files of JustMakeAwsomeCv (copied as fixtures) gives identical bytes
- Every forbidden transition has a test that fails when the rule is removed

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
