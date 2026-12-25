import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RULES_VERSION } from '@cooperationai/core';
import { isNewerVersion, needsConnect, NPM_LATEST_URL, UpdateChecker } from './index.js';

let dir: string;
let time: Date;
let asked: { url: string; init: RequestInit | undefined }[];
let answer: () => Response;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'coop-updates-'));
  time = new Date('2026-12-25T10:00:00Z');
  asked = [];
  answer = () => Response.json({ version: '0.3.0' });
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const checker = (version: string | null = '0.2.0') =>
  new UpdateChecker({
    version,
    configDir: join(dir, 'config'),
    now: () => time,
    fetch: ((url: string, init?: RequestInit) => {
      asked.push({ url, init });
      return Promise.resolve().then(answer);
    }) as typeof fetch,
  });
const hours = (n: number) => (time = new Date(time.getTime() + n * 3_600_000));

describe('newer version on npm (CA-49)', () => {
  it('compares versions as numbers', () => {
    expect(isNewerVersion('0.10.0', '0.9.9')).toBe(true);
    expect(isNewerVersion('0.2.0', '0.2.0')).toBe(false);
    expect(isNewerVersion('0.1.9', '0.2.0')).toBe(false);
    expect(isNewerVersion('1.0.0-beta.1', '0.2.0')).toBe(false);
    expect(isNewerVersion('0.3.0', null)).toBe(false);
  });

  it('asks at most once a day, also after a restart, and sends nothing about the user', async () => {
    const first = checker();
    const [a, b] = await Promise.all([first.status(), first.status()]);
    expect(a).toMatchObject({ enabled: true, latest: '0.3.0', newer: true });
    expect(b.latest).toBe('0.3.0');
    expect(asked).toHaveLength(1);
    expect(asked[0]?.url).toBe(NPM_LATEST_URL);
    expect(asked[0]?.init?.headers).toEqual({ accept: 'application/json' });
    expect(asked[0]?.init?.body).toBeUndefined();

    hours(23);
    expect((await checker().status()).newer).toBe(true);
    expect(asked).toHaveLength(1);
    hours(2);
    await checker().status();
    expect(asked).toHaveLength(2);
  });

  it('asks nothing when turned off, and shows no newer version then', async () => {
    const c = checker();
    await c.setEnabled(false);
    expect(await c.status()).toEqual({
      enabled: false,
      checkedAt: null,
      latest: null,
      newer: false,
    });
    expect(asked).toHaveLength(0);
    await c.setEnabled(true);
    expect((await c.status()).newer).toBe(true);
    await c.setEnabled(false);
    expect((await c.status()).newer).toBe(false);
  });

  it('offline or with a strange answer: no error, the next try a day later', async () => {
    answer = () => {
      throw new TypeError('fetch failed');
    };
    expect(await checker().status()).toMatchObject({ latest: null, newer: false });
    expect((await checker().status()).checkedAt).toBe('2026-12-25T10:00:00.000Z');
    expect(asked).toHaveLength(1);
    hours(25);
    answer = () => Response.json({ version: '<b>9.9.9</b>' });
    expect((await checker().status()).latest).toBeNull();
    // A strange answer does not replace the version known before.
    hours(25);
    answer = () => Response.json({ version: '0.3.0' });
    await checker().status();
    hours(25);
    answer = () => Response.json({ version: '<b>9.9.9</b>' });
    expect((await checker().status()).latest).toBe('0.3.0');
    // Without a version (development) npm is not asked at all.
    hours(25);
    await checker(null).status();
    expect(asked).toHaveLength(4);
  });

  it('starts again from a damaged file', async () => {
    mkdirSync(join(dir, 'config'));
    writeFileSync(join(dir, 'config', 'updates.json'), 'null');
    expect((await checker().status()).latest).toBe('0.3.0');
    expect(JSON.parse(readFileSync(join(dir, 'config', 'updates.json'), 'utf8'))).toMatchObject({
      latest: '0.3.0',
    });
  });
});

describe('projects that need "coop connect" (CA-49)', () => {
  it('are those with older or missing rules, not those with rules of their own', () => {
    const rules = (text: string) => {
      mkdirSync(join(dir, '.coop'), { recursive: true });
      writeFileSync(join(dir, '.coop', 'AGENTS.md'), text);
      return needsConnect(dir);
    };
    const ours = (version: number) =>
      `<!-- Managed by CooperationAI (coop connect); rules version ${version}. Do not edit -->`;
    expect(needsConnect(dir)).toBe(true);
    expect(rules(ours(RULES_VERSION - 1))).toBe(true);
    expect(rules(ours(RULES_VERSION))).toBe(false);
    expect(rules('# My own rules\n')).toBe(false);
  });
});
