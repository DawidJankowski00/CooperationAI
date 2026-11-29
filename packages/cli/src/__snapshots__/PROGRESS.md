# demo — progress

Updated 2026-11-29 12:00 UTC. Generated from the task files by `coop progress` — only the **Notes** at the end are edited by hand.

## At a glance

```
Merged work  [##............................]   7 %   0.5 d of 7 d
Accepted                                       21 %   1.5 d (merged + waiting for the merge)

  merged                                 1
  accepted, to merge                     1
  to review — by another model family    1
  being fixed                            0
  being written                          1
  ready to take                          0
  waiting                                3
  blocked                                0
```

## Your move (owner)

- Answer Q1: which port?
- Merge CA-01 — Task files
- Accept or reject CA-06 — Docs

## Who is doing what

- **antigravity** (gemini) — writing CA-03 (Agents & <rules>)
- **claude-code** (claude) — free — can take a ready task

## Queue

Step 0 is in work now; step 1 comes next; step N comes after the step before it. Each task says whether it can start now.

### Step 0

- **CA-01** Task files — accepted, to merge; accepted — waiting for the merge
- **CA-02** Graph — to review — by another model family; waits for a reviewer of another family than claude · 2/3
- **CA-03** Agents & <rules> — being written; antigravity is writing it

### Step 1

- **CA-04** Server — waiting; after CA-01, CA-02
- **CA-05** About page — waiting; waits for an answer to Q1

### Step 2

- **CA-07** Package — waiting; after CA-04

## Progress by area

```
Core     [##..........]  14 %  CA-00 CA-01 CA-02 CA-03
Web app  [............]   0 %  CA-04 CA-05
Other    [............]   0 %  CA-07
```

## Epics

- **CA-E1** Release — 0 % (0 d of 1 d)

## Merged (1)

- CA-00 Monorepo, 0.5d — a1b2c3d

## Notes

<!-- notes:start -->

<!-- notes:end -->
