import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_TRUSTED_SKILL_SOURCES,
  defaultProjectConfig,
  parseProjectConfig,
  projectConfigPath,
  readProjectConfig,
  writeProjectConfig,
} from './project-config.js';

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'coop-config-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('projectConfigSchema & parseProjectConfig', () => {
  it('fills all defaults for an empty object', () => {
    const config = defaultProjectConfig();
    expect(config).toEqual({
      prefix: 'CA',
      tasksDir: '.coop/tasks',
      workMode: 'safe',
      planFile: '.coop/plan.md',
      areas: [],
      checks: ['pnpm check'],
      reviewPolicy: {
        requireDifferentFamily: true,
        maxRepairRounds: 1,
      },
      agentTasks: {
        requireApproval: false,
        requireApprovalForFirstPlan: true,
      },
      issues: {
        label: 'coop',
        autoImportMinutes: 0,
        closeOnMerge: true,
      },
      runs: {
        maxParallel: 2,
        permissionFlags: {},
        auto: { enabled: false, agents: [] },
      },
      notifications: {
        toast: false,
        quietHours: null,
      },
      trustedSkillSources: [...DEFAULT_TRUSTED_SKILL_SOURCES],
      port: 4747,
      language: 'en',
      theme: 'system',
    });
  });

  it('keeps nested defaults when only part of a nested section is provided', () => {
    const parsed = parseProjectConfig(
      JSON.stringify({
        prefix: 'LE',
        issues: { label: 'enhancement' },
        agentTasks: { requireApproval: true },
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.config.prefix).toBe('LE');
    expect(parsed.config.issues).toEqual({
      label: 'enhancement',
      autoImportMinutes: 0,
      closeOnMerge: true,
    });
    expect(parsed.config.agentTasks).toEqual({
      requireApproval: true,
      requireApprovalForFirstPlan: true,
    });
  });

  it('preserves unknown keys for forward compatibility', () => {
    const parsed = parseProjectConfig(JSON.stringify({ futureFlag: true }));
    expect(parsed.ok && parsed.config['futureFlag']).toBe(true);
  });

  it('reports invalid JSON and schema errors without throwing', () => {
    const badJson = parseProjectConfig('{ broken', 'config.json');
    expect(badJson.ok).toBe(false);
    if (!badJson.ok) expect(badJson.reason).toContain('Invalid JSON');

    const badValues = parseProjectConfig(
      JSON.stringify({ prefix: 'lower', port: 80, language: 'de' }),
      'config.json',
    );
    expect(badValues.ok).toBe(false);
    if (!badValues.ok) {
      expect(badValues.reason).toContain('prefix');
      expect(badValues.reason).toContain('port');
      expect(badValues.reason).toContain('language');
    }

    const weakenedReview = parseProjectConfig(
      JSON.stringify({ reviewPolicy: { requireDifferentFamily: false, maxRepairRounds: 2 } }),
      'config.json',
    );
    expect(weakenedReview.ok).toBe(false);
  });

  it('validates notifications config and rejects invalid quiet hours clock times', () => {
    const partial = parseProjectConfig(JSON.stringify({ notifications: { toast: true } }));
    expect(partial.ok).toBe(true);
    if (partial.ok) {
      expect(partial.config.notifications).toEqual({ toast: true, quietHours: null });
    }

    const valid = parseProjectConfig(
      JSON.stringify({
        notifications: { toast: true, quietHours: { start: '22:00', end: '07:00' } },
      }),
    );
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.config.notifications).toEqual({
        toast: true,
        quietHours: { start: '22:00', end: '07:00' },
      });
    }

    for (const bad of [
      { start: '25:00', end: '07:00' },
      { start: '7:00', end: '08:00' },
      { start: '22:00', end: '22:60' },
      { start: '22:00', end: 'morning' },
    ]) {
      const parsed = parseProjectConfig(
        JSON.stringify({ notifications: { toast: true, quietHours: bad } }),
        'config.json',
      );
      expect(parsed.ok).toBe(false);
      if (!parsed.ok) {
        expect(parsed.reason).toContain('notifications.quietHours');
      }
    }
  });
});

describe('readProjectConfig & writeProjectConfig', () => {
  it('returns defaults with exists: false when .coop/config.json is absent', async () => {
    const result = await readProjectConfig(dir);
    expect(result).toEqual({
      ok: true,
      path: projectConfigPath(dir),
      exists: false,
      config: defaultProjectConfig(),
    });
  });

  it('writes atomically and reads back identically', async () => {
    const written = await writeProjectConfig(dir, {
      prefix: 'MYAPP',
      areas: ['Core', 'Web'],
      language: 'pl',
      theme: 'dark',
    });
    const read = await readProjectConfig(dir);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.exists).toBe(true);
    expect(read.config).toEqual(written);
  });

  it('reports a corrupted config file without throwing', async () => {
    await writeProjectConfig(dir, {});
    await writeFile(projectConfigPath(dir), 'not json', 'utf8');
    const result = await readProjectConfig(dir);
    expect(result.ok).toBe(false);
  });
});
