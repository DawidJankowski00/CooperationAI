import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkReleaseFolder, releaseDependencies, RELEASE_SKILLS } from './check.js';

let dir: string;

function write(rel: string, content: string) {
  const full = join(dir, rel);
  mkdirSync(join(full, '..'), { recursive: true });
  writeFileSync(full, content, 'utf8');
}

function goodRelease(pkg: Record<string, unknown> = {}) {
  write(
    'package.json',
    JSON.stringify({
      name: 'cooperationai',
      version: '0.1.0',
      type: 'module',
      license: 'MIT',
      bin: { coop: 'bin.js', cooperationai: 'bin.js' },
      dependencies: { fastify: '^5.12.8', zod: '^4.6.7' },
      ...pkg,
    }),
  );
  write('bin.js', '#!/usr/bin/env node\nimport { z } from "zod";\n');
  write('LICENSE', 'MIT License\n');
  write('web/index.html', '<!doctype html><title>CooperationAI</title>');
  for (const skill of RELEASE_SKILLS)
    write(`skills/${skill}/SKILL.md`, `---\nname: ${skill}\n---\n`);
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'coop-release-check-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('release folder check (CA-41)', () => {
  it('accepts a bundled package with the web app, the own skills and npm dependencies only', () => {
    goodRelease();
    expect(checkReleaseFolder(dir)).toEqual([]);
  });

  it('refuses workspace ranges and unpublished @cooperationai packages', () => {
    goodRelease({
      dependencies: { '@cooperationai/core': 'workspace:*', zod: '^4.6.7' },
      optionalDependencies: { thing: 'workspace:^' },
    });
    expect(checkReleaseFolder(dir)).toEqual([
      'dependencies.@cooperationai/core uses "workspace:*"',
      'dependencies.@cooperationai/core is not published; it must be bundled into bin.js',
      'optionalDependencies.thing uses "workspace:^"',
    ]);
  });

  it('refuses a release without the web app or an own skill', () => {
    goodRelease();
    rmSync(join(dir, 'web'), { recursive: true });
    rmSync(join(dir, 'skills', 'coop-plan'), { recursive: true });
    expect(checkReleaseFolder(dir)).toEqual([
      'web/index.html is missing',
      'skills/coop-plan/SKILL.md is missing',
    ]);
  });

  it('refuses a release without a license', () => {
    goodRelease({ license: undefined });
    rmSync(join(dir, 'LICENSE'));
    expect(checkReleaseFolder(dir)).toEqual(['license is missing', 'LICENSE file is missing']);
  });

  it('refuses a bin.js that still imports workspace packages, lacks the shebang, or is missing', () => {
    goodRelease({ private: true });
    write('bin.js', 'import { run } from "@cooperationai/core";\n');
    expect(checkReleaseFolder(dir)).toEqual([
      'package is private',
      'bin.js has no node shebang',
      'bin.js still imports @cooperationai/* instead of bundling it',
    ]);
    rmSync(join(dir, 'bin.js'));
    expect(checkReleaseFolder(dir)).toEqual([
      'package is private',
      'bin.coop points to missing bin.js',
      'bin.cooperationai points to missing bin.js',
    ]);
  });

  it('collects the npm dependencies of the CLI and the bundled workspace packages', () => {
    expect(
      releaseDependencies([
        { dependencies: { '@cooperationai/core': 'workspace:*' } },
        { dependencies: { zod: '^4.6.7', fastify: '^5.12.8' } },
        { dependencies: { zod: '^4.0.0', '@modelcontextprotocol/sdk': '^1.32.2' } },
      ]),
    ).toEqual({ '@modelcontextprotocol/sdk': '^1.32.2', fastify: '^5.12.8', zod: '^4.6.7' });
  });
});
