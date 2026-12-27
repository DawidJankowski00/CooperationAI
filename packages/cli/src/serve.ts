import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer as createHttpServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listRegisteredProjects, loadProjectState, type Project } from '@cooperationai/core';
import { createServer as createCoopServer, type CoopServer } from '@cooperationai/server';
import { progressView, readNotes, renderHtml } from './progress.js';

/**
 * Finds the built web app directory for the bundled `cooperationai` package (CA-22):
 * prefers `dist/web/` bundled alongside the CLI, then falls back to workspace `packages/web/dist`.
 */
export function resolveBundledWebDistDir(
  baseDir: string = dirname(fileURLToPath(import.meta.url)),
): string | null {
  for (const candidate of [resolve(baseDir, 'web'), resolve(baseDir, '../../web/dist')]) {
    if (existsSync(join(candidate, 'index.html'))) return candidate;
  }
  return null;
}

export interface StartCoopServerOptions {
  project?: Project | null;
  port?: number;
  env?: NodeJS.ProcessEnv;
  now?: () => Date;
  webDistDir?: string | null;
  /** What the Settings page shows as the running version (CA-49). */
  version?: string;
  instanceId?: string;
  /** Called when the owner stops the server on the Settings page. */
  onStopRequest?: () => void;
}

function projectSlug(project: Project): string {
  const raw = basename(project.root)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return raw || 'project';
}

function samePath(a: string, b: string): boolean {
  const na = resolve(a);
  const nb = resolve(b);
  return process.platform === 'win32' ? na.toLowerCase() === nb.toLowerCase() : na === nb;
}

function uniqueId(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base}-${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/** Starts the full CooperationAI local server with the bundled web app (CA-22). */
export async function startCoopServer(
  options: StartCoopServerOptions = {},
): Promise<{ server: CoopServer; port: number; url: string }> {
  const project = options.project ?? null;
  const webDistDir =
    options.webDistDir === undefined ? resolveBundledWebDistDir() : options.webDistDir;
  const registryOptions = options.env ? { env: options.env } : undefined;
  let inlineProjects: { id: string; name: string; path: string }[] | undefined;
  if (project) {
    // Only pass an inline project when this folder is not already registered, and pick an id that
    // cannot collide with an existing registered project of the same folder name (CA-22).
    const registered = await listRegisteredProjects(registryOptions);
    const alreadyRegistered = registered.some((entry) => samePath(entry.path, project.root));
    if (!alreadyRegistered) {
      const takenIds = new Set(registered.map((entry) => entry.id));
      inlineProjects = [
        {
          id: uniqueId(projectSlug(project), takenIds),
          name: basename(project.root),
          path: project.root,
        },
      ];
    }
  }
  const server = createCoopServer({
    ...(options.port !== undefined ? { port: options.port } : {}),
    webDistDir,
    ...(registryOptions ? { registry: registryOptions } : {}),
    ...(options.env ? { ghEnv: options.env } : {}),
    ...(inlineProjects ? { projects: inlineProjects } : {}),
    ...(options.now ? { now: options.now } : {}),
    ...(options.version ? { version: options.version } : {}),
    ...(options.instanceId ? { instanceId: options.instanceId } : {}),
    ...(options.onStopRequest ? { onStopRequest: options.onStopRequest } : {}),
  });
  const started = await server.start();
  return { server, port: started.port, url: started.url };
}

/**
 * Minimal read-only progress server (CA-10); kept for compatibility and unit tests.
 */
export function startProgressServer(
  project: Project,
  port: number,
  now: () => Date,
): Promise<{ server: Server; url: string }> {
  const server = createHttpServer((request, response) => {
    const host = (request.headers.host ?? '').replace(/:\d+$/, '');
    if (host !== '127.0.0.1' && host !== 'localhost') {
      response
        .writeHead(403, { 'content-type': 'text/plain; charset=utf-8' })
        .end('Forbidden host.\n');
      return;
    }
    if (request.method !== 'GET' || (request.url !== '/' && request.url !== '/index.html')) {
      response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Not found.\n');
      return;
    }
    try {
      const view = progressView(
        project,
        loadProjectState(project),
        now(),
        readNotes(join(project.coopDir, 'PROGRESS.md')),
      );
      response
        .writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
        .end(renderHtml(view));
    } catch (error) {
      response
        .writeHead(500, { 'content-type': 'text/plain; charset=utf-8' })
        .end(
          `The page could not be built: ${error instanceof Error ? error.message : String(error)}\n`,
        );
    }
  });
  return new Promise((resolvePromise, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      const { port: actual } = server.address() as AddressInfo;
      resolvePromise({ server, url: `http://127.0.0.1:${actual}/` });
    });
  });
}

/** Opens a URL in the default browser (Windows, macOS, Linux). */
export function openBrowser(url: string): void {
  const [command, args] =
    process.platform === 'win32'
      ? ['cmd', ['/c', 'start', '""', url]]
      : process.platform === 'darwin'
        ? ['open', [url]]
        : ['xdg-open', [url]];
  spawn(command, args, { detached: true, windowsHide: true, stdio: 'ignore' }).unref();
}
