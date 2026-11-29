---
id: CA-08
title: Web app: dependency graph
area: Web app
kind: task
parent:
origin: owner
status: done
assignee:
author: claude-code
author_family: claude
reviewer: antigravity
reviewer_family: gemini
depends_on: [CA-07]
blocked_by: []
files: [packages/web/src/graph/**]
estimate: 1d
branch: feat/graph-view
worktree: C:\dev\CooperationAI-wt\CA-08
round: 0
merged: 132912a
issue:
blocked_reason:
---

# CA-08 — Web app: dependency graph

Plan: [00-main-plan.md](../00-main-plan.md) §5.3. Common definition of done: [README](README.md#common-definition-of-done-every-task).

## Goal

See at a glance what blocks what.

## Scope

- [x] Layered left-to-right layout (elkjs or dagre), coloured by status — own layout, see Decisions
- [x] Critical path highlighted, epics as groups
- [x] Click opens the task; zoom and pan; readable with 60+ tasks

## Definition of done (besides the common one)

- Playwright: the JustMakeAwsomeCv fixture renders all 40 tasks without overlap (snapshot)

## Log (author)

Commit `43d378a` on `feat/graph-view` (base `ef6996c`), worktree `C:\dev\CooperationAI-wt\CA-08`.

**Done** (`packages/web/src/graph/`)
- `layout.ts` — `layoutGraph(tasks)`: columns by the longest dependency chain (sources at 0; a cycle stops counting where it closes, so it cannot loop); rows: epic members kept together, then barycentre ordering refined by 4 forward/backward sweeps to reduce crossings; fixed box size, so boxes never overlap; a dependency on an epic is drawn from its subtasks; dependencies on unknown tasks ignored (the board reports them); one dashed frame per epic and column, with gaps so a frame never covers another task; edges as curves from the right side of a task to the left side of the ones waiting for it. `criticalEdges(path)`.
- `GraphPage.tsx` (`/p/:id/graph`, "Graph" in the nav) — SVG view: boxes coloured by state (the same tones as the progress view), merged faded, critical path with thick outlines and red arrows, epic frames labelled; zoom in / out / fit buttons, mouse wheel zoom around the cursor, drag to pan; **every task is a button reachable with Tab** (accessible name "CA-05 Progress view — waiting, on the critical path"), Enter / Space / click opens a details panel (state, critical path, depends on, unblocks, estimate, area, author, reviewer) over the canvas, edges of the selected task highlighted; a task reached with Tab is scrolled into view; "Show merged tasks" switch; legend; live refresh on server events, keeping the previous graph during a refresh. A plan too big to fit at a readable size (scale < 0.65) starts readable at the first columns; "Fit to the screen" shows all of it.
- `graph.css` — light and dark through the existing CSS variables.
- API: `getGraph(projectId)` in the contract, the HTTP client (from `/about`, `/tasks` — full `depends_on` — and `/board` — critical path) and the example data (with the example tasks' dependencies).
- Texts: 27 keys in EN and PL.

**Outside `files`**: `packages/web/src/api/{contract,client,mock}.ts`, `packages/web/src/app/{routes,Layout}.tsx`, `packages/web/src/i18n/{en,pl}.ts`, `packages/web/e2e/graph.spec.ts`, `packages/web/e2e/about.spec.ts` (the new nav link is a new Tab stop).

**Decisions**
- No elkjs / dagre: the graph is a layered DAG with equal boxes, which a ~200-line layout does deterministically and testably (snapshot below); elkjs is ~1 MB and asynchronous, dagre is unmaintained. The scope's "(elkjs or dagre)" named options, not a requirement.
- No task page exists yet (CA-09): "click opens the task" opens its details in a panel; CA-09 can turn the panel's heading into a link to the task page.

**Looked at** (screenshots in the session): example data in light with the panel open — the panel first narrowed the canvas and cut off tasks, now it floats over it; the 40 JustMakeAwsomeCv tasks in dark — fitted to the width they were unreadably small, now they start readable.

**Tests** — unit (8, `layout.test.ts`): every task right of its dependencies; epic dependency drawn from subtasks, no epic box; epic members together and frames never covering other tasks; cycle and unknown dependency survive; critical edges; **the 40 JustMakeAwsomeCv tasks: no overlaps, edges pointing right, and a snapshot of columns and rows** (`__snapshots__/le-layout.txt`, DoD); 65 tasks without overlaps. Playwright (6, `graph.spec.ts`): example data (8 tasks, no on-screen overlaps, critical path classes, epic label, accessible names); click → details → close; Tab reaches a task and Enter opens it; zoom in / out / fit change the scale, merged tasks can be hidden; Polish; **a real server with the 40 JustMakeAwsomeCv tasks: 40 boxes on screen, no overlap (DoD), readable start scale 0.65, after Fit everything inside the canvas and still no overlap**.

**Sabotage** (after the commit, each restored with `git checkout -- <file>`, tree clean afterwards)
1. Epics not kept together → `keeps the members of an epic together…` and `a plan of 65 tasks fits without overlaps` (2 failed).
2. Column from the first dependency instead of the longest chain → 2 failed incl. the layout snapshot.
3. Rows stacked into each other → 3 failed incl. the no-overlap tests.
4. A dependency on an epic ignored → `draws no epic box; a dependency on an epic comes from its subtasks`.
5. Critical path not marked → `marks the edges of the critical path`.
6. Big plans always fitted (unreadable) → Playwright `renders all 40 tasks without overlap` (the readable-scale check).
7. Enter does not open a task → Playwright `works with the keyboard…`.

**Checks**: `pnpm check` green (lint ✔ format ✔ typecheck ✔ test 576/576 ✔ build ✔ e2e 19/19 ✔); fresh clone of `43d378a` + `pnpm install --frozen-lockfile` (separate store — the shared one is still damaged) + `pnpm check` → exit 0.

Not checked: touch gestures (pinch zoom) on a touch screen; screen-reader navigation by ear; very wide plans beyond 65 tasks for performance (layout is O(columns × rows) per sweep).

<!-- Review rounds are appended below by the reviewer: "## Review round N (agent, family)" -->

## Review round 1 (antigravity, gemini)

Reviewed `43d378a` (`git diff main...HEAD`, 14 files). Clean, deterministic layered DAG layout with zero external graph-layout dependencies, epic grouping and frames, critical path highlighting, zoom/pan (buttons + wheel around cursor + drag), full keyboard accessibility (`Tab` + `Enter`/`Space` + focus reveal + details panel), EN/PL i18n, and strong unit + Playwright coverage including the 40-task JustMakeAwsomeCv fixture from a real server. No blocking findings; three minor nits:

1. [nit] `packages/web/src/graph/GraphPage.tsx:104-106` — When all tasks in a project are merged (e.g. the 40-task fixture) and the user unchecks "Show merged tasks", `layout.nodes.length === 0` unmounts `<Canvas>` along with the checkbox itself, so the user cannot re-enable merged tasks without reloading. Keeping the controls visible whenever `data.tasks.length > 0` avoids that.
2. [nit] `packages/web/src/graph/GraphPage.tsx:89` — `selected` is not reset when switching projects; harmless unless two projects share a task ID (e.g. `CA-01`), in which case the details panel stays open on the new project's task.
3. [nit] `packages/web/src/graph/layout.ts:168,201` — When the first node (`row === 0`) in a column belongs to an epic, `frame.y = MARGIN - FRAME_PAD - 14 = 0`, placing the frame's top stroke right on `y = 0` where half the stroke can clip slightly at the top edge.

Checks (in `C:\dev\CooperationAI-wt\CA-08`):
- `pnpm check` passed (lint ✔, format:check ✔, typecheck ✔, vitest 576/576 across 23 files ✔, build 6/6 ✔, Playwright e2e 19/19 ✔).
- Sabotages repeated and restored (`git checkout -- .`, `git status --short` clean):
  1. Ignored epic subtasks in `packages/web/src/graph/layout.ts:74` → `layout.test.ts > draws no epic box; a dependency on an epic comes from its subtasks` failed (`expected [] to deeply equal [ 'A>C', 'B>C' ]`).
  2. Always called `fitToScreen()` in `packages/web/src/graph/GraphPage.tsx:173` → Playwright `e2e/graph.spec.ts > renders all 40 tasks without overlap` failed (`Expected: 0.65, Received: 0.2725...`).
- Not checked: separate fresh `git clone`, touch pinch-zoom, screen reader by ear, Firefox/Safari, Linux/macOS.

Verdict: **done**.
