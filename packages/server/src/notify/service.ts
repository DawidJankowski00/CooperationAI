import type { ProjectStore } from '../project-store.js';
import type { LiveEventHub } from '../watcher.js';
import { collectAttention } from './attention.js';
import { Notifier } from './notifier.js';
import { sendWindowsToast, type ToastOptions } from './toast.js';

export const DEFAULT_NOTIFICATION_POLL_MS = 60_000;

export interface NotificationServiceOptions extends ToastOptions {
  /** Periodic check interval in ms (default 60_000; 0 disables the timer). */
  pollIntervalMs?: number;
  /** Clock function for deterministic tests. */
  now?: () => Date;
}

interface ProjectEntry {
  projectName: string;
  notifier: Notifier;
  running: boolean;
  rerun: boolean;
  unwatch: () => void;
}

/**
 * Wires `collectAttention`, `Notifier`, and `sendWindowsToast` to the live server (CA-35):
 * watches each connected project, checks on every project change and on a periodic timer
 * (so stale claims and the end of quiet hours are noticed without a file change), and
 * never crashes the server on delivery or config errors.
 */
export class NotificationService {
  private readonly entries = new Map<string, ProjectEntry>();
  private readonly inFlight = new Set<Promise<void>>();
  private readonly platform: NodeJS.Platform;
  private readonly toastOptions: ToastOptions;
  private readonly pollIntervalMs: number;
  private readonly now: () => Date;
  private timer: ReturnType<typeof setInterval> | null = null;
  private closed = false;

  constructor(
    private readonly store: ProjectStore,
    private readonly hub: LiveEventHub,
    options: NotificationServiceOptions = {},
  ) {
    this.platform = options.platform ?? process.platform;
    this.toastOptions = {
      platform: this.platform,
      ...(options.run ? { run: options.run } : {}),
    };
    this.pollIntervalMs = options.pollIntervalMs ?? DEFAULT_NOTIFICATION_POLL_MS;
    this.now = options.now ?? (() => new Date());
  }

  /** Starts watching connected projects, runs one initial pass, and starts the periodic timer. */
  async start(): Promise<void> {
    await this.syncAndCheckAll();
    if (this.closed || this.pollIntervalMs <= 0) return;
    this.timer = setInterval(() => {
      void this.syncAndCheckAll();
    }, this.pollIntervalMs);
    this.timer.unref?.();
  }

  /** Stops watchers and timers and waits for any in-flight check to finish. */
  async close(): Promise<void> {
    this.closed = true;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    for (const entry of this.entries.values()) {
      entry.unwatch();
    }
    this.entries.clear();
    await Promise.allSettled([...this.inFlight]);
  }

  private async syncAndCheckAll(): Promise<void> {
    if (this.closed) return;
    let summaries;
    try {
      summaries = await this.store.listProjects();
    } catch {
      return;
    }
    const checks: Promise<void>[] = [];
    for (const summary of summaries) {
      if (this.closed) return;
      const entry = await this.ensureProject(summary.id, summary.name);
      if (entry) checks.push(this.scheduleCheck(summary.id, entry));
    }
    await Promise.allSettled(checks);
  }

  private async ensureProject(
    projectId: string,
    fallbackName: string,
  ): Promise<ProjectEntry | null> {
    const existing = this.entries.get(projectId);
    if (existing) return existing;
    const project = await this.store.getProject(projectId);
    if (!project || this.closed) return null;
    const entry: ProjectEntry = {
      projectName: project.name || fallbackName,
      notifier: new Notifier({
        send: async (item) =>
          sendWindowsToast(`${entry.projectName} — ${item.title}`, item.message, this.toastOptions),
      }),
      running: false,
      rerun: false,
      unwatch: () => {},
    };
    entry.unwatch = this.hub.watch(
      project.id,
      { coopDir: project.coopDir, tasksDir: project.tasksDir },
      () => {
        void this.scheduleCheck(project.id, entry);
      },
    );
    this.entries.set(projectId, entry);
    return entry;
  }

  private scheduleCheck(projectId: string, entry: ProjectEntry): Promise<void> {
    if (this.closed) return Promise.resolve();
    if (entry.running) {
      entry.rerun = true;
      return Promise.resolve();
    }
    entry.running = true;
    const job = (async () => {
      try {
        do {
          entry.rerun = false;
          if (this.closed) break;
          await this.runOnce(projectId, entry);
        } while (entry.rerun && !this.closed);
      } finally {
        entry.running = false;
      }
    })();
    this.inFlight.add(job);
    void job.finally(() => this.inFlight.delete(job));
    return job;
  }

  private async runOnce(projectId: string, entry: ProjectEntry): Promise<void> {
    try {
      const project = await this.store.getProject(projectId);
      if (!project || this.closed) return;
      entry.projectName = project.name;
      if (this.platform !== 'win32') return;
      if (!project.config.notifications.toast) return;
      const currentNow = this.now();
      const state = this.store.loadState(project);
      const agents = this.store.getAgents(state, currentNow);
      const items = collectAttention(state, agents);
      await entry.notifier.notify(items, currentNow, project.config.notifications.quietHours);
    } catch {
      // Notification failures must never crash the server.
    }
  }
}
