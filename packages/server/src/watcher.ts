import { existsSync, watch, type FSWatcher } from 'node:fs';
import type { ServerResponse } from 'node:http';
import { basename } from 'node:path';

export type SseEventName = 'task_changed' | 'agent_changed' | 'config_changed';

export interface SseClient {
  projectId: string;
  res: ServerResponse;
}

export type HubListener = (
  projectId: string,
  event: SseEventName,
  data: Record<string, unknown>,
) => void;

interface WatchedProject {
  watchers: FSWatcher[];
  timers: Map<string, ReturnType<typeof setTimeout>>;
}

const DEBOUNCE_MS = 50;

/**
 * Watches `.coop/` and task folders of active projects and pushes server-sent events
 * (`task_changed`, `agent_changed`, `config_changed`) to connected browser clients
 * and internal server listeners (e.g. owner notifications).
 */
export class LiveEventHub {
  private readonly clients = new Set<SseClient>();
  private readonly listeners = new Map<string, Set<HubListener>>();
  private readonly watched = new Map<string, WatchedProject>();

  private hasSubscribers(projectId: string): boolean {
    if ([...this.clients].some((c) => c.projectId === projectId)) return true;
    const set = this.listeners.get(projectId);
    return set !== undefined && set.size > 0;
  }

  /** Registers an open HTTP response as an SSE subscriber and ensures its project is watched. */
  subscribe(
    projectId: string,
    dirs: { coopDir: string; tasksDir: string },
    res: ServerResponse,
  ): () => void {
    const client: SseClient = { projectId, res };
    this.clients.add(client);
    this.ensureWatched(projectId, dirs);
    return () => {
      this.clients.delete(client);
      if (!this.hasSubscribers(projectId)) {
        this.unwatch(projectId);
      }
    };
  }

  /** Registers an internal listener for project changes and ensures its project is watched. */
  watch(
    projectId: string,
    dirs: { coopDir: string; tasksDir: string },
    listener: HubListener,
  ): () => void {
    let set = this.listeners.get(projectId);
    if (!set) {
      set = new Set();
      this.listeners.set(projectId, set);
    }
    set.add(listener);
    this.ensureWatched(projectId, dirs);
    return () => {
      const current = this.listeners.get(projectId);
      if (current) {
        current.delete(listener);
        if (current.size === 0) this.listeners.delete(projectId);
      }
      if (!this.hasSubscribers(projectId)) {
        this.unwatch(projectId);
      }
    };
  }

  /** Broadcasts an SSE event immediately to all subscribers and listeners of `projectId`. */
  emit(projectId: string, event: SseEventName, data: Record<string, unknown>): void {
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const client of this.clients) {
      if (client.projectId !== projectId || client.res.writableEnded) continue;
      client.res.write(payload);
    }
    const set = this.listeners.get(projectId);
    if (set) {
      for (const listener of [...set]) {
        try {
          listener(projectId, event, data);
        } catch {
          // Internal listener errors never break event delivery.
        }
      }
    }
  }

  /** Ensures `fs.watch` is active on the project's `.coop/` and `tasksDir` folders. */
  private ensureWatched(projectId: string, dirs: { coopDir: string; tasksDir: string }): void {
    if (this.watched.has(projectId)) return;
    const entry: WatchedProject = { watchers: [], timers: new Map() };
    const schedule = (event: SseEventName, file: string) => {
      const key = `${event}:${file}`;
      const prev = entry.timers.get(key);
      if (prev) clearTimeout(prev);
      entry.timers.set(
        key,
        setTimeout(() => {
          entry.timers.delete(key);
          this.emit(projectId, event, { projectId, file, at: new Date().toISOString() });
        }, DEBOUNCE_MS),
      );
    };

    const watchDir = (dir: string, classify: (name: string) => SseEventName | null) => {
      if (!existsSync(dir)) return;
      try {
        const watcher = watch(dir, (_eventType, filename) => {
          const name = filename ? basename(filename.toString()) : '';
          if (name.endsWith('.lock') || name.endsWith('.tmp')) return;
          const event = classify(name);
          if (event) schedule(event, name);
        });
        watcher.on('error', () => {
          // Directory may have been removed; keep server running.
        });
        entry.watchers.push(watcher);
      } catch {
        // Ignore unwatcheable directories (e.g. removed between check and watch).
      }
    };

    watchDir(dirs.tasksDir, (name) => (!name || name.endsWith('.md') ? 'task_changed' : null));
    if (dirs.coopDir !== dirs.tasksDir) {
      watchDir(dirs.coopDir, (name) => {
        if (name === 'presence.json') return 'agent_changed';
        if (name === 'config.json' || name === 'plan.md' || name === 'PROGRESS.md')
          return 'config_changed';
        if (name === 'events.jsonl') return 'task_changed';
        return null;
      });
    }

    this.watched.set(projectId, entry);
  }

  private unwatch(projectId: string): void {
    const entry = this.watched.get(projectId);
    if (!entry) return;
    for (const timer of entry.timers.values()) clearTimeout(timer);
    for (const watcher of entry.watchers) watcher.close();
    this.watched.delete(projectId);
  }

  /** Stops all watchers, clears timers, and closes every open SSE response. */
  close(): void {
    this.listeners.clear();
    for (const projectId of [...this.watched.keys()]) this.unwatch(projectId);
    for (const client of [...this.clients]) {
      if (!client.res.writableEnded) client.res.end();
      this.clients.delete(client);
    }
  }
}
