import { existsSync, readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { RULES_FILE, RULES_VERSION, rulesFileVersion, writeFileAtomic } from '@cooperationai/core';

/** Where the newest published version is read. The request carries nothing about the user. */
export const NPM_LATEST_URL = 'https://registry.npmjs.org/cooperationai/latest';
const DAY_MS = 24 * 60 * 60 * 1000;
const PLAIN_VERSION = /^\d{1,6}\.\d{1,6}\.\d{1,6}$/;

export interface UpdateState {
  /** The owner may turn the check off; then nothing is asked. */
  enabled: boolean;
  /** When npm was asked the last time, also when that failed. */
  checkedAt: string | null;
  /** The newest version npm answered with. */
  latest: string | null;
}

export interface UpdateStatus extends UpdateState {
  /** `latest` is newer than the running version. */
  newer: boolean;
}

/** Whether version `a` is newer than `b` (plain `x.y.z`; anything else is never newer). */
export function isNewerVersion(a: string | null, b: string | null): boolean {
  if (!a || !b || !PLAIN_VERSION.test(a) || !PLAIN_VERSION.test(b)) return false;
  const [x, y] = [a.split('.').map(Number), b.split('.').map(Number)];
  for (let i = 0; i < 3; i++) {
    const diff = (x[i] ?? 0) - (y[i] ?? 0);
    if (diff !== 0) return diff > 0;
  }
  return false;
}

export interface UpdateCheckerOptions {
  /** The running version; null (tests, development) = npm is never asked. */
  version: string | null;
  /** The machine's config folder; the state is kept there in `updates.json`. */
  configDir: string;
  now: () => Date;
  fetch?: typeof fetch;
}

/** Asks npm for the newest version at most once a day, only when somebody looks (CA-49). */
export class UpdateChecker {
  private checking: Promise<void> | null = null;

  constructor(private readonly options: UpdateCheckerOptions) {}

  private get file() {
    return join(this.options.configDir, 'updates.json');
  }

  private read(): UpdateState {
    let raw: Record<string, unknown> = {};
    try {
      raw = JSON.parse(readFileSync(this.file, 'utf8')) as Record<string, unknown>;
    } catch {
      // No file yet, or a damaged one: the defaults.
    }
    const { enabled, checkedAt, latest } = raw ?? {};
    return {
      enabled: enabled !== false,
      checkedAt: typeof checkedAt === 'string' ? checkedAt : null,
      latest: typeof latest === 'string' && PLAIN_VERSION.test(latest) ? latest : null,
    };
  }

  private async write(change: Partial<UpdateState>) {
    await mkdir(dirname(this.file), { recursive: true });
    await writeFileAtomic(this.file, `${JSON.stringify({ ...this.read(), ...change }, null, 2)}\n`);
  }

  private isDue(state: UpdateState): boolean {
    if (this.options.version === null || !state.enabled) return false;
    const last = state.checkedAt === null ? NaN : Date.parse(state.checkedAt);
    const age = this.options.now().getTime() - last;
    // A date in the future (the clock was changed) does not block the check for ever.
    return !(age >= 0 && age < DAY_MS);
  }

  private async check(): Promise<void> {
    // Written before asking, so a slow or failing npm is not asked again and again.
    await this.write({ checkedAt: this.options.now().toISOString() });
    try {
      const response = await (this.options.fetch ?? fetch)(NPM_LATEST_URL, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(4000),
      });
      if (!response.ok) return;
      const { version } = (await response.json()) as { version?: unknown };
      if (typeof version === 'string' && PLAIN_VERSION.test(version))
        await this.write({ latest: version });
    } catch {
      // Offline: tried again tomorrow.
    }
  }

  async status(): Promise<UpdateStatus> {
    if (this.isDue(this.read())) {
      this.checking ??= this.check().finally(() => (this.checking = null));
    }
    // A folder that cannot be written must not break the page.
    await this.checking?.catch(() => undefined);
    const state = this.read();
    return { ...state, newer: state.enabled && isNewerVersion(state.latest, this.options.version) };
  }

  async setEnabled(enabled: boolean): Promise<void> {
    await this.write({ enabled });
  }
}

/** Whether `coop connect` has to be run in the project to get the current rules. */
export function needsConnect(root: string): boolean {
  const file = join(root, RULES_FILE);
  if (!existsSync(file)) return true;
  const version = rulesFileVersion(readFileSync(file, 'utf8'));
  // Not ours: the owner wrote the rules, `coop connect` keeps them.
  return version !== null && version < RULES_VERSION;
}
