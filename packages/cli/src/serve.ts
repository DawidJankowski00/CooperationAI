import { spawn } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { loadProjectState, type Project } from '@cooperationai/core';
import { progressView, readNotes, renderHtml } from './progress.js';
import { join } from 'node:path';

/**
 * Until the full local server (CA-05), `coop serve` shows the progress page: read-only, built
 * from the task files on every request, on 127.0.0.1 only. A request whose Host is not this
 * machine is refused (no DNS rebinding).
 */
export function startProgressServer(
  project: Project,
  port: number,
  now: () => Date,
): Promise<{ server: Server; url: string }> {
  const server = createServer((request, response) => {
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
  spawn(command, args, { detached: true, stdio: 'ignore' }).unref();
}
