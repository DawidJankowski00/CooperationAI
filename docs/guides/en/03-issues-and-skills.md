# 3. GitHub issues and skills

[Polska wersja](../pl/03-issues-i-skille.md) · [All guides](README.md)

## GitHub issues

CooperationAI uses your locally signed-in GitHub CLI (`gh`) — no extra token or cloud app is needed.

### Import issues as tasks

- Open **Issues** in the web app (defaults to label `coop`, configured in `.coop/config.json` → `issues.label`).
- Click **Import** on one issue or **Import all** to create task files linked via `issue: <number>`.
- Issue bodies are quoted as untrusted data, never instructions.
- Optional periodic import: set `issues.autoImportMinutes` in `.coop/config.json` (default `0`, disabled).

### Automatic close on merge

When you click **Merge** on a task linked to a GitHub issue (with `issues.closeOnMerge: true`, the default):
- CooperationAI comments with the task id and merge commit SHA and closes the issue.
- If closing fails (e.g. offline), the merge still succeeds; the failure appears under **Progress → Your move** and is retried on the next `coop serve` start.

## Skills

### CooperationAI's own skills

`coop connect` and `coop worktree` automatically install three local skills for your detected agent tools (excluded via `.git/info/exclude`):
- `coop-workflow` — taking, submitting, reviewing and repairing tasks
- `coop-plan` — drafting a project plan or feature breakdown as small tasks
- `coop-skill-scout` — requesting a skill when an agent hits a library/tool gap

### Searching, installing and updating skills

Open **Skills** in the web app (or let an agent call `coop_request_skill`):
- **Search** scans your project stack and queries the skills directory (`skills.sh`).
- Matches from **trusted sources** (configured in `.coop/config.json` → `trustedSkillSources`, default: `anthropics/skills`, `openai/skills`, `vercel-labs/agent-skills`) are installed automatically, pinned to their git commit in `.coop/skills-lock.json`.
- Matches from any other source are **proposed only**: you see the source, commit, file list, scripts warning and preview before clicking **Install** or **Dismiss**.
- **Commit pinning & symlink safety:** clicking **Install** installs the exact commit you previewed, and symbolic links are never followed or installed.
- **Check updates / Update / Remove:** check for newer commits with a per-file diff before applying, or remove third-party skills cleanly.
