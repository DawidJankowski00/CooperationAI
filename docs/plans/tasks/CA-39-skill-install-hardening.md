---
id: CA-39
title: Skills: install the previewed commit, never follow symlinks
area: Skills
kind: task
parent:
origin: agent:claude-code
status: todo
assignee:
author:
author_family:
reviewer:
reviewer_family:
depends_on: [CA-17]
blocked_by: []
files: [packages/core/src/skills/**]
estimate: 0.5d
branch:
worktree:
round: 0
merged:
issue:
blocked_reason:
---

# CA-39 — Skills: install the previewed commit, never follow symlinks

Plan: [00-main-plan.md](../00-main-plan.md) §10.2. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

What the owner installs is exactly what the owner saw, and a skill from another repository can only carry its own files. From Gemini's review of CA-17 (notes 1 and 2).

## Scope

- [ ] `installProposal` installs the proposal's `commit`: fetch that commit (e.g. `git fetch --depth 1 origin <sha>` then `git checkout <sha>`), and refuse with a clear reason when it is gone
- [ ] `readSkillFiles` (and the folder walk of `fetchRepoSkills`) uses `lstat` and skips symbolic links (and anything that is not a regular file or folder), so a cloned repository cannot pull in files from outside it
- [ ] The proposal lists skipped links in its file list as "(link, not installed)"
- [ ] `updateSkill` keeps working on the newest commit, after the diff was shown

## Definition of done (besides the common one)

- Test: a proposal is searched at commit A, the repository moves to commit B, and Install puts in A's files with the lock pinned to A
- Test (POSIX, skipped on Windows when links cannot be created): a skill folder with a link to a file outside the repository → the link is neither previewed nor installed
- Sabotage of both guards → the tests fail

## Log (author)

<!-- what was done (tick the scope items), decisions, sabotage proofs, local check results -->

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->
