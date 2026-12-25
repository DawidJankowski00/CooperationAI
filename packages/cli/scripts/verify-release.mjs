// Installs the packed `cooperationai` tarball (CA-41) the way a user would, into a clean temporary
// npm prefix with an empty cache, and checks it works:
// `coop --help`, `coop serve` serving the web app, and `coop connect` installing the own skills.
// Everything runs in a temporary folder with its own HOME and CooperationAI config; it needs the
// npm registry for the package's dependencies. Usage: node verify-release.mjs [path/to/tarball]
import { execFileSync, execSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { setTimeout, clearTimeout } from 'node:timers';
import { fileURLToPath } from 'node:url';

const cliDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const tarball = resolve(
  process.argv[2] ??
    join(
      cliDir,
      readdirSync(cliDir).find((n) => /^cooperationai-.*\.tgz$/.test(n)) ?? 'missing.tgz',
    ),
);
if (!existsSync(tarball)) {
  process.stderr.write(`verify: no tarball at ${tarball}; run "pnpm release:pack" first.\n`);
  process.exit(1);
}

const win = process.platform === 'win32';
const temp = mkdtempSync(join(tmpdir(), 'coop-release-'));
const prefix = join(temp, 'prefix');
const home = join(temp, 'home');
const fakeBin = join(temp, 'fake-bin');
mkdirSync(home, { recursive: true });
mkdirSync(fakeBin, { recursive: true });
// A fake `claude` on PATH, so `coop connect` detects Claude Code and installs the own skills.
writeFileSync(join(fakeBin, win ? 'claude.cmd' : 'claude'), win ? '@echo off\r\n' : '#!/bin/sh\n', {
  mode: 0o755,
});
const binDir = win ? prefix : join(prefix, 'bin');
const env = {
  ...process.env,
  HOME: home,
  USERPROFILE: home,
  APPDATA: join(temp, 'appdata'),
  XDG_CONFIG_HOME: join(temp, 'xdg'),
  COOP_CONFIG_DIR: join(temp, 'coop-config'),
  npm_config_cache: join(temp, 'npm-cache'),
  PATH: `${binDir}${win ? ';' : ':'}${fakeBin}${win ? ';' : ':'}${process.env.PATH}`,
};
const coop = join(binDir, win ? 'coop.cmd' : 'coop');
let server = null;
const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  process.stdout.write(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}\n`);
};

try {
  execSync(`npm install -g --prefix "${prefix}" "${tarball}"`, { env, stdio: 'pipe' });
  check('installs from the tarball into a clean prefix', existsSync(coop), coop);

  const help = execSync(`"${coop}" --help`, { env, encoding: 'utf8' });
  check('coop --help', help.includes('coop — CooperationAI'));

  const project = join(temp, 'new-app');
  mkdirSync(project);
  const connected = execSync(`"${coop}" connect --init-git`, {
    cwd: project,
    env,
    encoding: 'utf8',
  });
  check('coop connect --init-git', connected.includes('Connected'));
  check(
    'own skills installed by coop connect',
    existsSync(join(project, '.claude', 'skills', 'coop-workflow', 'SKILL.md')),
  );

  server = spawn(`"${coop}" serve --port 0`, { cwd: project, env, shell: true });
  const url = await new Promise((resolveUrl, reject) => {
    let output = '';
    const timer = setTimeout(() => reject(new Error(`no URL from coop serve: ${output}`)), 30_000);
    server.stdout.on('data', (chunk) => {
      output += chunk;
      const found = /http:\/\/127\.0\.0\.1:\d+/.exec(output);
      if (found) {
        clearTimeout(timer);
        resolveUrl(found[0]);
      }
    });
  });
  const page = await (await globalThis.fetch(`${url}/`)).text();
  check('coop serve serves the web app', page.includes('<title>CooperationAI</title>'), url);
  const projects = await (await globalThis.fetch(`${url}/api/v1/projects`)).json();
  check(
    'coop serve lists the connected project',
    projects.some((p) => p.id === 'new-app'),
  );

  // The background server of the desktop shortcut (CA-49), then stopped as the Settings page does.
  const version = execSync(`"${coop}" --version`, { env, encoding: 'utf8' }).trim();
  check('coop --version', /^\d+\.\d+\.\d+/.test(version), version);
  const openAndStop = async () => {
    const app = JSON.parse(
      execSync(`"${coop}" app --no-open --json`, {
        env,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'inherit'],
      }),
    );
    const html = await (await globalThis.fetch(`${app.url}/`)).text();
    const token = /name="coop-token" content="(\w+)"/.exec(html)?.[1] ?? '';
    const stopped = await globalThis.fetch(`${app.url}/api/v1/app/stop`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-coop-token': token },
      body: '{}',
    });
    return { ...app, stopped: stopped.ok };
  };
  const found = await openAndStop();
  check('coop app finds the running server', !found.started && found.url === url && found.stopped);
  const own = await openAndStop();
  check(
    'coop app starts a server in the background, which stops on request',
    own.started && own.stopped,
  );
} catch (error) {
  check(
    'verification ran to the end',
    false,
    error instanceof Error ? error.message : String(error),
  );
} finally {
  // Stop only the server this script started, with its process tree.
  if (server?.pid) {
    try {
      if (win)
        execFileSync('taskkill', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
      else process.kill(server.pid, 'SIGTERM');
    } catch {
      // already gone
    }
  }
  await new Promise((r) => setTimeout(r, 300));
  rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}
const failed = results.filter((ok) => !ok).length;
process.stdout.write(failed ? `${failed} check(s) failed\n` : 'release verified\n');
process.exit(failed ? 1 : 0);
