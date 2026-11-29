import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  COOP_CONFIG_DIR_ENV,
  RegistryError,
  getConfigDir,
  getRegistryPath,
  listRegisteredProjects,
  pruneMissingProjects,
  readRegistry,
  registerProject,
  unregisterProject,
} from './registry.js';

let tempRoot: string;
let configDir: string;

beforeEach(async () => {
  tempRoot = await mkdtemp(join(tmpdir(), 'coop-registry-'));
  configDir = join(tempRoot, 'override-config');
});

afterEach(async () => {
  await rm(tempRoot, { recursive: true, force: true });
});

describe('getConfigDir & env override', () => {
  it('honours COOP_CONFIG_DIR over APPDATA and XDG_CONFIG_HOME', () => {
    const dir = getConfigDir({
      platform: 'win32',
      homeDir: join(tempRoot, 'home'),
      env: {
        [COOP_CONFIG_DIR_ENV]: configDir,
        APPDATA: join(tempRoot, 'fake-appdata'),
        XDG_CONFIG_HOME: join(tempRoot, 'fake-xdg'),
      },
    });
    expect(dir).toBe(resolve(configDir));
  });

  it('never touches APPDATA when COOP_CONFIG_DIR is set in process.env', async () => {
    const fakeAppData = join(tempRoot, 'fake-appdata');
    const projectDir = join(tempRoot, 'proj-a');
    await mkdir(join(projectDir, '.coop'), { recursive: true });

    const prevOverride = process.env[COOP_CONFIG_DIR_ENV];
    const prevAppData = process.env['APPDATA'];
    process.env[COOP_CONFIG_DIR_ENV] = configDir;
    process.env['APPDATA'] = fakeAppData;
    try {
      await registerProject({ path: projectDir, name: 'Proj A' });
      await expect(access(join(configDir, 'projects.json'))).resolves.toBeUndefined();
      await expect(access(join(fakeAppData, 'CooperationAI', 'projects.json'))).rejects.toThrow();
    } finally {
      if (prevOverride === undefined) Reflect.deleteProperty(process.env, COOP_CONFIG_DIR_ENV);
      else process.env[COOP_CONFIG_DIR_ENV] = prevOverride;
      if (prevAppData === undefined) Reflect.deleteProperty(process.env, 'APPDATA');
      else process.env['APPDATA'] = prevAppData;
    }
  });

  it('uses APPDATA on Windows and XDG_CONFIG_HOME (or ~/.config) elsewhere', () => {
    expect(
      getConfigDir({
        platform: 'win32',
        homeDir: 'C:\\Users\\alice',
        env: { APPDATA: 'C:\\Users\\alice\\AppData\\Roaming' },
      }),
    ).toBe(join('C:\\Users\\alice\\AppData\\Roaming', 'CooperationAI'));

    expect(
      getConfigDir({
        platform: 'win32',
        homeDir: 'C:\\Users\\alice',
        env: {},
      }),
    ).toBe(join('C:\\Users\\alice', 'AppData', 'Roaming', 'CooperationAI'));

    expect(
      getConfigDir({
        platform: 'linux',
        homeDir: '/home/alice',
        env: { XDG_CONFIG_HOME: '/home/alice/.xdg' },
      }),
    ).toBe(join('/home/alice/.xdg', 'cooperationai'));

    expect(
      getConfigDir({
        platform: 'darwin',
        homeDir: '/Users/alice',
        env: {},
      }),
    ).toBe(join('/Users/alice', '.config', 'cooperationai'));
  });
});

describe('registry operations', () => {
  const opts = () => ({
    homeDir: join(tempRoot, 'fake-home'),
    env: {
      [COOP_CONFIG_DIR_ENV]: configDir,
      APPDATA: join(tempRoot, 'fake-appdata'),
      XDG_CONFIG_HOME: join(tempRoot, 'fake-xdg'),
    },
  });

  it('returns an empty registry when projects.json does not exist', async () => {
    expect(await readRegistry(opts())).toEqual({ version: 1, projects: [] });
    expect(await listRegisteredProjects(opts())).toEqual([]);
  });

  it('registers, updates without duplicating, and unregisters projects', async () => {
    const proj = join(tempRoot, 'My App');
    await mkdir(join(proj, '.coop'), { recursive: true });

    const first = await registerProject(
      { path: proj, now: new Date('2026-01-01T00:00:00.000Z') },
      opts(),
    );
    expect(first.id).toBe('my-app');
    expect(first.name).toBe('My App');

    const second = await registerProject(
      { path: proj, name: 'Renamed App', now: new Date('2026-01-02T00:00:00.000Z') },
      opts(),
    );
    expect(second.id).toBe('my-app');
    expect(second.name).toBe('Renamed App');
    expect(second.lastOpenedAt).toBe('2026-01-02T00:00:00.000Z');
    expect((await readRegistry(opts())).projects).toHaveLength(1);

    expect(await unregisterProject({ id: 'my-app' }, opts())).toBe(true);
    expect(await unregisterProject({ id: 'my-app' }, opts())).toBe(false);
    expect((await readRegistry(opts())).projects).toHaveLength(0);
  });

  it('refuses a duplicate explicit id and rejects duplicate ids on read', async () => {
    const projA = join(tempRoot, 'proj-a');
    const projB = join(tempRoot, 'proj-b');
    await mkdir(projA, { recursive: true });
    await mkdir(projB, { recursive: true });

    await registerProject({ path: projA, id: 'x' }, opts());
    await expect(registerProject({ path: projB, id: 'x' }, opts())).rejects.toBeInstanceOf(
      RegistryError,
    );
    expect((await readRegistry(opts())).projects).toHaveLength(1);

    // Unregister by explicit path does not touch unrelated ids.
    expect(await unregisterProject({ path: projA }, opts())).toBe(true);
    expect((await readRegistry(opts())).projects).toHaveLength(0);

    // Hand-edited projects.json with duplicate ids is rejected by readRegistry.
    const filePath = getRegistryPath(opts());
    await writeFile(
      filePath,
      JSON.stringify({
        version: 1,
        projects: [
          { id: 'dup', name: 'A', path: projA, addedAt: '2026-01-01T00:00:00.000Z' },
          { id: 'dup', name: 'B', path: projB, addedAt: '2026-01-01T00:00:00.000Z' },
        ],
      }),
      'utf8',
    );
    await expect(readRegistry(opts())).rejects.toBeInstanceOf(RegistryError);
  });

  it('tolerates moved or deleted project folders and can prune them', async () => {
    const okProj = join(tempRoot, 'ok-proj');
    const uninitProj = join(tempRoot, 'uninit-proj');
    const goneProj = join(tempRoot, 'gone-proj');
    await mkdir(join(okProj, '.coop'), { recursive: true });
    await mkdir(uninitProj, { recursive: true });
    await mkdir(join(goneProj, '.coop'), { recursive: true });

    await registerProject({ path: okProj }, opts());
    await registerProject({ path: uninitProj }, opts());
    await registerProject({ path: goneProj }, opts());

    // Simulate the user deleting or moving goneProj after connecting it.
    await rm(goneProj, { recursive: true, force: true });

    const listed = await listRegisteredProjects(opts());
    expect(listed.map((p) => [p.name, p.availability])).toEqual([
      ['ok-proj', 'ok'],
      ['uninit-proj', 'uninitialized'],
      ['gone-proj', 'missing'],
    ]);

    const removed = await pruneMissingProjects(opts());
    expect(removed.map((p) => p.name)).toEqual(['gone-proj']);
    expect((await readRegistry(opts())).projects.map((p) => p.name)).toEqual([
      'ok-proj',
      'uninit-proj',
    ]);
  });

  it('throws RegistryError on corrupted registry JSON', async () => {
    const filePath = getRegistryPath(opts());
    await mkdir(configDir, { recursive: true });
    await writeFile(filePath, '{ not valid', 'utf8');
    await expect(readRegistry(opts())).rejects.toBeInstanceOf(RegistryError);
  });
});
