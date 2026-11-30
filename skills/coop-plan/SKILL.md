---
name: coop-plan
description: Turn a project start, a new feature or work found on the way into CooperationAI tasks — epics, small tasks of 0.5–1.5 days with 3–7 sub-points, dependencies, files, estimates, definitions of done and owner questions — and create them with coop_plan or coop_create_task. Use when the owner asks to plan a project or a feature, to "split this into tasks", or when you find work outside your current task.
---

# Planning with CooperationAI

Tasks are created only through the tools — `coop_plan` (a whole plan or feature, checked as a whole and written all or nothing), `coop_create_task` (one task), or `coop task new … --as <tool>` without MCP. Never write task files by hand.

## When

- **Project start or "plan feature X"**: read the README, the plan file (`.coop/plan.md` or the project's), the code layout and the owner's goal; then send the whole plan in **one** `coop_plan` call. A feature is **one epic** with its subtasks; its subtasks may depend on existing tasks by id.
- **Work found during a task** (a missing feature, a bug, a clean-up): one `coop_create_task`, and **do not do that work in your current task**. CooperationAI adds a line "Found during this task: <id>" to the log of the task you are writing, so the reviewer sees it.
- The owner sees what you created on the Dispatch page ("From agents"): proposals wait there until accepted (always for the first plan of a project, or when the owner asks to approve every agent task), and the owner may edit or reject them.

## Sizing rules (the core refuses a plan that breaks them)

- A task is **0.5–1.5 days** of work with **one result that can be reviewed on its own**. Above 2 days is refused: split it.
- Bigger work is an **epic** (only a title and a goal); its subtasks name it as `parent`. An epic is never taken; it is done when all its subtasks are merged.
- Every task has:
  - a `goal` — one sentence, the result;
  - `scope_items` — **3–7** sub-points, each a concrete piece the reviewer can tick;
  - `files` — glob patterns of what it changes, so overlaps between tasks are visible;
  - `depends_on` — task ids, or keys of tasks in the same plan;
  - `definition_of_done` — how it is checked (which tests, which manual check);
  - `estimate` — `0.5d`, `1d` or `1.5d`.
- **Prefer several independent small tasks over one long chain**: two agents of different families should be able to work at the same time. A dependency only where a task really needs the other's result.
- Something only the owner can decide (a product choice, a name, a paid service): an owner **question** in `questions`; the tasks that need the answer list its key in `blocked_by`. Tasks that do not need it go ahead.

## How a good plan looks

- Foundations first (data model, shared helpers), then the parts that build on them in parallel, then integration and docs.
- Each task's files differ from the others' where possible; two tasks changing the same files cannot be in progress together.
- Tests belong to the task that writes the code, not to a separate "write tests" task.
- No task named "misc", "polish" or "refactor everything": say what changes and how it is checked.

## Example

Owner's goal: *"Let people download the progress view as a CSV file."* One `coop_plan` call:

```json coop_plan
{
  "epics": [
    {
      "key": "export",
      "title": "CSV export of the progress view",
      "goal": "The owner downloads the task list with states and estimates as a CSV file."
    }
  ],
  "tasks": [
    {
      "key": "csv-rows",
      "title": "Progress rows as CSV text",
      "parent": "export",
      "goal": "A pure function turns the progress rows into RFC 4180 CSV text.",
      "scope_items": [
        "Header row from the chosen columns",
        "Quoting of commas, quotes and line breaks",
        "UTF-8 with a byte order mark so spreadsheets read accents"
      ],
      "definition_of_done": ["Unit tests for quoting, empty values and accents"],
      "files": ["src/export/csv.ts", "src/export/csv.test.ts"],
      "estimate": "0.5d"
    },
    {
      "key": "csv-route",
      "title": "Download route for the CSV file",
      "parent": "export",
      "goal": "GET /api/progress.csv answers with the CSV file of the current project.",
      "scope_items": [
        "Route with text/csv and a file name with the project and date",
        "Uses the progress rows of the current project",
        "404 for an unknown project"
      ],
      "definition_of_done": ["Server test downloading the file from a temporary project"],
      "files": ["src/server/routes/export.ts", "src/server/routes/export.test.ts"],
      "depends_on": ["csv-rows"],
      "estimate": "1d"
    },
    {
      "key": "csv-button",
      "title": "Download button on the progress page",
      "parent": "export",
      "goal": "A Download CSV button on the progress page saves the file.",
      "scope_items": [
        "Button next to the page title, in both languages",
        "Disabled while the page is loading",
        "Keyboard reachable with an accessible name"
      ],
      "definition_of_done": ["Browser test: the click downloads a file with the expected header"],
      "files": ["src/web/progress/**"],
      "depends_on": ["csv-route"],
      "blocked_by": ["columns"],
      "estimate": "0.5d"
    }
  ],
  "questions": [
    {
      "key": "columns",
      "text": "Which columns should the CSV have: id, title, state and estimate only, or also author, reviewer and area?"
    }
  ]
}
```

The result names the new ids. If the project asks for approval, the tasks are `proposed` until the owner accepts them on the page.

## Without MCP

`coop task new --title "…" --goal "…" --scope "a;b;c" --done "…" --files "src/a/**" --estimate 1d --depends CA-03 --as <tool>` — one task per command; `coop ask "…" --as <tool>` for an owner question.
