---
name: coop-connect
description: Connect a repository or folder to CooperationAI when the owner asks in Polish or English — e.g. "Podłącz CooperationAI do tego projektu", "Podłącz CooperationAI do <path or URL>", "Connect CooperationAI to this project", "Connect CooperationAI to https://github.com/…". Runs coop connect, shows the report, and offers to draft the initial plan.
---

# Connect a project to CooperationAI

Use this skill when the owner asks to connect a project, folder, or git repository URL to CooperationAI (in Polish or English).

## Steps

1. **Identify the target** from the owner's message:
   - "this project" / "tego projektu" / no path given → current working folder (`.`).
   - A local folder path → pass that path directly.
   - A git repository URL (`https://…`, `git@…`, `ssh://…`) → ask the owner where to clone it first (unless they already gave a folder), then pass `--into <folder>`.
2. **Run connect**:
   - Run `coop connect <target>` (or `npx -y cooperationai connect <target>` when `coop` is not on `PATH`).
   - If the target folder is not a git repository yet, ask the owner before re-running with `--init-git`.
3. **Show the report** concisely in the owner's language:
   - what was created, changed, or kept as it is;
   - which agent tools and skills were configured;
   - remind them they can open the local web app with `coop serve --open`.
4. **Offer the next step**:
   - Ask whether the owner wants you to draft the initial plan and tasks for the project (using the `coop-plan` skill and `coop_plan` tool).
