import { createServer, type Server } from 'node:http';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  appBrowser,
  cliVersion,
  ensureServer,
  findRunningServer,
  removeServerRecord,
  writeServerRecord,
} from './app.js';
import { appIcon, desktopShortcut } from './shortcut.js';
import { testProject } from './test-project.js';

let temp: string;
let env: NodeJS.ProcessEnv;
let config: string;
const servers: Server[] = [];
beforeEach(() => {
  temp = mkdtempSync(join(tmpdir(), 'coop-app-'));
  config = join(temp, 'config');
  mkdirSync(join(temp, 'desktop'));
  env = { COOP_CONFIG_DIR: config, COOP_DESKTOP_DIR: join(temp, 'desktop') };
});
afterEach(() => {
  for (const server of servers.splice(0)) server.close();
  rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
});

/** A server that answers `/health` with this id, as `coop serve` does. */
async function fakeServer(id: string): Promise<string> {
  const server = createServer((_request, response) =>
    response.end(JSON.stringify({ ok: true, id })),
  );
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

describe('coop --version (CA-49)', () => {
  it('prints the version of the package, in a project or not', async () => {
    const { version } = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
    ) as { version: string };
    const p = testProject();
    try {
      expect(await p.coop('--version')).toEqual({ code: 0, out: `${version}\n`, err: '' });
      expect(JSON.parse((await p.coopIn(temp, '-v', '--json')).out)).toEqual({ version });
    } finally {
      p.remove();
    }
    // The published package has package.json next to bin.js; another package's is not ours.
    writeFileSync(join(temp, 'package.json'), '{"name":"cooperationai","version":"9.9.9"}');
    expect(cliVersion(temp)).toBe('9.9.9');
    writeFileSync(join(temp, 'package.json'), '{"name":"other","version":"1.0.0"}');
    expect(cliVersion(temp)).toBeNull();
  });
});

describe('finding or starting the server (CA-49)', () => {
  it('uses the running one; a stale record or another program on the port is not it', async () => {
    const url = await fakeServer('one');
    await writeServerRecord(env, { id: 'one', url, pid: 1 });
    const never = () => {
      throw new Error('must not start');
    };
    expect(await ensureServer({ env, start: never })).toEqual({ url, started: false });

    await writeServerRecord(env, { id: 'other', url, pid: 1 });
    expect(await findRunningServer(env)).toBeNull();
    // Only the address coop serve listens on is asked, although this one would answer too.
    const other = url.replace('127.0.0.1', 'localhost');
    await writeServerRecord(env, { id: 'one', url: other, pid: 1 });
    expect(await findRunningServer(env)).toBeNull();
  });

  it('starts one in the background, only one for two clicks at once', async () => {
    let starts = 0;
    const start = () => {
      starts++;
      void fakeServer('new').then((url) => writeServerRecord(env, { id: 'new', url, pid: 1 }));
      return { exited: () => false };
    };
    const both = await Promise.all([ensureServer({ env, start }), ensureServer({ env, start })]);
    expect(starts).toBe(1);
    expect(both.map((r) => r.started).sort()).toEqual([false, true]);
    expect(both[0]?.url).toBe(both[1]?.url);
  });

  it('says where the output is when the server ends at once', async () => {
    await expect(ensureServer({ env, start: () => ({ exited: () => true }) })).rejects.toThrow(
      'server.log',
    );
  });

  it('a stopped server removes only its own record', async () => {
    const url = await fakeServer('two');
    await writeServerRecord(env, { id: 'two', url, pid: 1 });
    removeServerRecord(env, 'one');
    expect(await findRunningServer(env)).toMatchObject({ id: 'two' });
    removeServerRecord(env, 'two');
    expect(existsSync(join(config, 'server.json'))).toBe(false);
  });

  it('prefers Edge, then Chrome, for a window of its own', () => {
    const e = { ProgramFiles: 'C:\\P', LOCALAPPDATA: 'C:\\L' };
    expect(appBrowser(e, () => true)).toMatch(/msedge\.exe$/);
    expect(appBrowser(e, (path) => path.includes('chrome'))).toMatch(/chrome\.exe$/);
    expect(appBrowser(e, () => false)).toBeNull();
  });
});

describe('coop shortcut (CA-49)', () => {
  it('is refused on other systems and from the temporary folder of npx', async () => {
    await expect(desktopShortcut({ env, platform: 'linux' })).rejects.toThrow('Windows only');
    await expect(
      desktopShortcut({ env, platform: 'win32', bin: 'C:\\npm-cache\\_npx\\1\\bin.js' }),
    ).rejects.toThrow('npm install -g cooperationai');
  });

  it('has a valid icon', () => {
    const icon = appIcon();
    expect(icon.readUInt16LE(2)).toBe(1);
    expect(icon.readUInt32LE(14) + icon.readUInt32LE(18)).toBe(icon.length);
  });

  it.runIf(process.platform === 'win32')(
    'creates it on the given desktop, again without a second one, and removes only its own',
    async () => {
      const bin = join(temp, "it's a folder", 'bin.js');
      mkdirSync(join(bin, '..'));
      writeFileSync(bin, '');
      const path = join(temp, 'desktop', 'CooperationAI.lnk');
      expect(await desktopShortcut({ env, bin })).toEqual({ result: 'created', path });
      expect((await desktopShortcut({ env, bin })).result).toBe('created');
      const read = execFileSync(
        'powershell.exe',
        [
          '-NoProfile',
          '-Command',
          '$l = (New-Object -ComObject WScript.Shell).CreateShortcut($env:LNK); $l.TargetPath; $l.Arguments',
        ],
        { env: { ...process.env, LNK: path }, encoding: 'utf8' },
      );
      const [target, args] = read.trim().split(/\r?\n/);
      expect(target?.toLowerCase()).toBe(process.execPath.toLowerCase());
      expect(args).toBe(`"${bin}" app`);
      expect(existsSync(join(config, 'cooperationai.ico'))).toBe(true);

      expect((await desktopShortcut({ env, remove: true })).result).toBe('removed');
      expect(existsSync(path)).toBe(false);
      expect((await desktopShortcut({ env, remove: true })).result).toBe('none');

      // The owner's own shortcut with the same name stays.
      execFileSync(
        'powershell.exe',
        [
          '-NoProfile',
          '-Command',
          '$l = (New-Object -ComObject WScript.Shell).CreateShortcut($env:LNK); $l.TargetPath = "C:\\Windows\\notepad.exe"; $l.Save()',
        ],
        { env: { ...process.env, LNK: path } },
      );
      const before = readFileSync(path);
      await expect(desktopShortcut({ env, bin })).rejects.toThrow('not made by CooperationAI');
      await expect(desktopShortcut({ env, remove: true })).rejects.toThrow('left as it is');
      expect(readFileSync(path).equals(before)).toBe(true);
    },
    60_000,
  );
});
