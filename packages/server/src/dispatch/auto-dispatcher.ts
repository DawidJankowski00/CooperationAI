import { existsSync, readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { adapterById, headlessStatus } from '@cooperationai/adapters';
import { withFileLock, writeFileAtomic } from '@cooperationai/core';
import type { ProjectStore, ServerProject } from '../project-store.js';
import type { RunManager } from '../runs/index.js';
import {
  planAutoDispatch,
  startKey,
  type PoolAgent,
  type PlannedStart,
  type WaitingTask,
} from './plan.js';

/** Where the automatic starts are recorded, so a (task, role, round) starts only once. */
export const AUTO_DISPATCH_FILE = '.coop/auto-dispatch.json';

interface Ledger {
  /** start key → run id */
  started: Record<string, string>;
}

export interface AutoDispatchStatus {
  enabled: boolean;
  agents: string[];
  /** Allowed agents that cannot run headless, with the reason (they are left out). */
  skippedAgents: { agentId: string; reason: string }[];
  /** What the last round started and why the other tasks wait. */
  lastTick: {
    at: string;
    started: PlannedStart[];
    waiting: WaitingTask[];
    errors: WaitingTask[];
  } | null;
}

function ledgerPath(root: string): string {
  return join(root, AUTO_DISPATCH_FILE);
}

function readLedger(root: string): Ledger {
  const path = ledgerPath(root);
  if (!existsSync(path)) return { started: {} };
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as Partial<Ledger>;
    const started: Record<string, string> = {};
    if (parsed.started && typeof parsed.started === 'object') {
      for (const [k, v] of Object.entries(parsed.started))
        if (typeof v === 'string') started[k] = v;
    }
    return { started };
  } catch {
    // A broken ledger is treated as empty: at worst a (task, role, round) starts once more.
    return { started: {} };
  }
}

/** The allowed agents that can run headless, and the others with the reason. */
export function autoDispatchPool(agents: readonly string[]): {
  pool: PoolAgent[];
  skipped: { agentId: string; reason: string }[];
} {
  const pool: PoolAgent[] = [];
  const skipped: { agentId: string; reason: string }[] = [];
  for (const raw of agents) {
    const agentId = raw.trim().toLowerCase();
    // Only agents whose headless command the docs confirm (CA-40); the RunManager refuses the
    // others too, so they are listed here instead of failing on every round.
    const status = headlessStatus(agentId);
    if (!status.startable) {
      skipped.push({ agentId, reason: status.reason });
      continue;
    }
    pool.push({ agentId, family: adapterById(agentId)?.defaultFamily ?? 'other' });
  }
  return { pool, skipped };
}

/**
 * Auto-dispatch (main plan §13, CA-31): on every tick, for each project with `runs.auto.enabled`,
 * plans the starts (`planAutoDispatch`) and starts them through the RunManager, which still checks
 * the family rule, the parallel limit and one run per task. Off by default; pausing is setting
 * `enabled` to false.
 */
export class AutoDispatcher {
  private timer: ReturnType<typeof setInterval> | null = null;
  private ticking: Promise<void> | null = null;
  private readonly lastTicks = new Map<string, NonNullable<AutoDispatchStatus['lastTick']>>();

  constructor(
    private readonly store: ProjectStore,
    private readonly runs: RunManager,
    private readonly options: { now?: () => Date; onStarted?: (projectId: string) => void } = {},
  ) {}

  /** Ticks every `intervalMs` until `stop()`. */
  startTimer(intervalMs: number): void {
    if (this.timer || intervalMs <= 0) return;
    this.timer = setInterval(() => void this.tickAll(), intervalMs);
    this.timer.unref?.();
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await this.ticking;
  }

  status(project: ServerProject): AutoDispatchStatus {
    const auto = project.config.runs.auto;
    const { skipped } = autoDispatchPool(auto.agents);
    return {
      enabled: auto.enabled,
      agents: [...auto.agents],
      skippedAgents: skipped,
      lastTick: this.lastTicks.get(project.id) ?? null,
    };
  }

  /** One round over every registered project. Rounds never overlap. */
  async tickAll(): Promise<void> {
    if (this.ticking) return this.ticking;
    this.ticking = (async () => {
      for (const summary of await this.store.listProjects()) {
        const project = await this.store.getProject(summary.id);
        if (project) await this.tick(project).catch(() => undefined);
      }
    })().finally(() => {
      this.ticking = null;
    });
    return this.ticking;
  }

  /** One round for one project; returns what it started. */
  async tick(project: ServerProject): Promise<PlannedStart[]> {
    const auto = project.config.runs.auto;
    if (!auto.enabled) return [];
    const now = (this.options.now ?? (() => new Date()))();
    const { pool } = autoDispatchPool(auto.agents);
    const path = ledgerPath(project.root);
    await mkdir(dirname(path), { recursive: true });
    // Everything is read under the ledger's lock, so two rounds never start the same task.
    return withFileLock(path, async () => {
      const state = this.store.loadState(project);
      const running = this.runs
        .listRuns(project)
        .filter((r) => r.status === 'running')
        .map((r) => ({ taskId: r.taskId, agentId: r.agentId }));
      const ledger = readLedger(project.root);
      const plan = planAutoDispatch({
        graph: state.graph,
        pool,
        running,
        maxParallel: project.config.runs.maxParallel,
        alreadyStarted: new Set(Object.keys(ledger.started)),
      });
      const started: PlannedStart[] = [];
      const errors: WaitingTask[] = [];
      for (const start of plan.starts) {
        const loaded = state.tasks.find((t) => t.task.id === start.taskId);
        if (!loaded) continue;
        try {
          const record = await this.runs.startRun(project, loaded.task, {
            taskId: start.taskId,
            agentId: start.agentId,
            family: start.family,
            role: start.role,
            language: project.config.language,
          });
          ledger.started[startKey(start.taskId, start.role, start.round)] = record.id;
          started.push(start);
        } catch (error) {
          errors.push({
            taskId: start.taskId,
            reason: error instanceof Error ? error.message : String(error),
          });
        }
      }
      if (started.length > 0) {
        await writeFileAtomic(path, `${JSON.stringify(ledger, null, 2)}\n`);
        this.options.onStarted?.(project.id);
      }
      this.lastTicks.set(project.id, {
        at: now.toISOString(),
        started,
        waiting: plan.waiting,
        errors,
      });
      return started;
    });
  }
}
