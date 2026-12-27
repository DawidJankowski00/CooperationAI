import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getConfigDir, withFileLock, writeFileAtomic } from '@cooperationai/core';
import { CliError, EXIT } from './io.js';
import { openBrowser } from './serve.js';

const here = dirname(fileURLToPath(import.meta.url));

/** The version of this package: next to `bin.js` in the published one, above `dist` here. */
export function cliVersion(baseDir: string = here): string | null {
  for (const file of [resolve(baseDir, 'package.json'), resolve(baseDir, '../package.json')]) {
    try {
      const pkg = JSON.parse(readFileSync(file, 'utf8')) as { name?: string; version?: string };
      if (pkg.name === 'cooperationai' && pkg.version) return pkg.version;
    } catch {
      // Not there: the next place.
    }
  }
  return null;
}

/** The script `node` runs for `coop`. */
export const binPath = (): string => join(here, 'bin.js');

/** The running `coop serve` of this machine, kept in `server.json` of the config folder. */
export interface ServerRecord {
  id: string;
  url: string;
  pid: number;
}

const recordFile = (env: NodeJS.ProcessEnv) => join(getConfigDir({ env }), 'server.json');
export const serverLogFile = (env: NodeJS.ProcessEnv) => join(getConfigDir({ env }), 'server.log');

export const newServerId = (): string => randomBytes(8).toString('hex');

function readRecord(env: NodeJS.ProcessEnv): ServerRecord | null {
  try {
    const raw = JSON.parse(readFileSync(recordFile(env), 'utf8')) as Partial<ServerRecord>;
    return typeof raw.id === 'string' &&
      typeof raw.pid === 'number' &&
      typeof raw.url === 'string' &&
      /^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(raw.url)
      ? { id: raw.id, url: raw.url, pid: raw.pid }
      : null;
  } catch {
    return null;
  }
}

export async function writeServerRecord(
  env: NodeJS.ProcessEnv,
  record: ServerRecord,
): Promise<void> {
  mkdirSync(getConfigDir({ env }), { recursive: true });
  await writeFileAtomic(recordFile(env), `${JSON.stringify(record, null, 2)}\n`);
}

/** Removes the record when it is still about this server (another one may have started since). */
export function removeServerRecord(env: NodeJS.ProcessEnv, id: string): void {
  if (readRecord(env)?.id === id) rmSync(recordFile(env), { force: true });
}

/** The recorded server when it really answers as that server; a stale record gives null. */
export async function findRunningServer(env: NodeJS.ProcessEnv): Promise<ServerRecord | null> {
  const record = readRecord(env);
  if (!record) return null;
  try {
    const response = await fetch(`${record.url}/api/v1/health`, {
      signal: AbortSignal.timeout(2000),
    });
    const health = (await response.json()) as { id?: unknown };
    return health.id === record.id ? record : null;
  } catch {
    return null;
  }
}

/** Starts `coop serve` detached from this process, with its output in `server.log`. */
function spawnServer(env: NodeJS.ProcessEnv, bin: string): { exited: () => boolean } {
  const log = openSync(serverLogFile(env), 'w');
  const child = spawn(process.execPath, [bin, 'serve'], {
    // Not the current folder: it could not be moved or deleted while the server runs.
    cwd: homedir(),
    env,
    detached: true,
    windowsHide: true,
    stdio: ['ignore', log, log],
  });
  closeSync(log);
  let exited = false;
  child.on('error', () => (exited = true));
  child.on('exit', () => (exited = true));
  child.unref();
  return { exited: () => exited };
}

export interface EnsureServerOptions {
  env: NodeJS.ProcessEnv;
  /** Starts the server; tests start one in this process. */
  start?: (env: NodeJS.ProcessEnv) => { exited: () => boolean };
  timeoutMs?: number;
}

/** The running server, or a new one in the background. Two calls at once start only one. */
export async function ensureServer(
  options: EnsureServerOptions,
): Promise<{ url: string; started: boolean }> {
  const { env, timeoutMs = 20_000 } = options;
  mkdirSync(getConfigDir({ env }), { recursive: true });
  return withFileLock(
    join(getConfigDir({ env }), 'server-start'),
    async () => {
      const running = await findRunningServer(env);
      if (running) return { url: running.url, started: false };
      const child = (options.start ?? ((e) => spawnServer(e, binPath())))(env);
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline && !child.exited()) {
        const found = await findRunningServer(env);
        if (found) return { url: found.url, started: true };
        await new Promise((done) => setTimeout(done, 150));
      }
      throw new CliError(
        EXIT.refused,
        `The server did not start; its output is in ${serverLogFile(env)}.`,
      );
    },
    { timeoutMs: timeoutMs + 10_000, staleMs: timeoutMs + 10_000 },
  );
}

/** Edge or Chrome, which can show a page in a window of its own; null when neither is there. */
export function appBrowser(
  env: NodeJS.ProcessEnv = process.env,
  exists: (path: string) => boolean = existsSync,
): string | null {
  for (const program of [
    'Microsoft\\Edge\\Application\\msedge.exe',
    'Google\\Chrome\\Application\\chrome.exe',
  ]) {
    for (const root of [env['ProgramFiles(x86)'], env['ProgramFiles'], env['LOCALAPPDATA']]) {
      if (root && exists(join(root, program))) return join(root, program);
    }
  }
  return null;
}

/** Opens the page in its own window (Windows with Edge or Chrome), else in the default browser. */
export function openAppWindow(url: string, env: NodeJS.ProcessEnv): void {
  const browser = process.platform === 'win32' ? appBrowser(env) : null;
  if (browser) {
    // `windowsHide` would hide the browser window itself.
    // eslint-disable-next-line no-restricted-syntax
    spawn(browser, [`--app=${url}`], { detached: true, stdio: 'ignore' }).unref();
  } else openBrowser(url);
}
