import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The own skills the published package must carry (`coop connect` and `coop setup` install them). */
export const RELEASE_SKILLS = ['coop-workflow', 'coop-plan', 'coop-skill-scout', 'coop-connect'];

const DEP_FIELDS = ['dependencies', 'optionalDependencies', 'peerDependencies'] as const;

/**
 * Problems of a release folder before `npm pack` (CA-41); an empty list means it can be published.
 * The published package is one bundled `bin.js` with the web app and the own skills next to it,
 * and real npm dependencies only: a `workspace:` range or an `@cooperationai/*` dependency would
 * fail for everyone installing it, and so would a missing `web/` or `skills/` folder.
 */
export function checkReleaseFolder(dir: string): string[] {
  const problems: string[] = [];
  const pkgPath = join(dir, 'package.json');
  if (!existsSync(pkgPath)) return ['package.json is missing'];
  let pkg: Record<string, unknown>;
  try {
    pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as Record<string, unknown>;
  } catch {
    return ['package.json is not valid JSON'];
  }
  if (pkg['name'] !== 'cooperationai') problems.push('package name is not "cooperationai"');
  if (pkg['private'] === true) problems.push('package is private');
  if (typeof pkg['license'] !== 'string' || !pkg['license']) problems.push('license is missing');
  if (!existsSync(join(dir, 'LICENSE'))) problems.push('LICENSE file is missing');
  for (const field of DEP_FIELDS) {
    const deps = pkg[field];
    if (!deps || typeof deps !== 'object') continue;
    for (const [name, range] of Object.entries(deps as Record<string, unknown>)) {
      if (typeof range === 'string' && range.startsWith('workspace:'))
        problems.push(`${field}.${name} uses "${range}"`);
      if (name.startsWith('@cooperationai/'))
        problems.push(`${field}.${name} is not published; it must be bundled into bin.js`);
    }
  }
  const bin = pkg['bin'];
  const bins = bin && typeof bin === 'object' ? (bin as Record<string, unknown>) : {};
  for (const name of ['coop', 'cooperationai']) {
    const target = bins[name];
    if (typeof target !== 'string') problems.push(`bin.${name} is missing`);
    else if (!existsSync(join(dir, target)))
      problems.push(`bin.${name} points to missing ${target}`);
  }
  const binJs = join(dir, 'bin.js');
  if (existsSync(binJs)) {
    const code = readFileSync(binJs, 'utf8');
    if (!code.startsWith('#!/usr/bin/env node')) problems.push('bin.js has no node shebang');
    if (/from\s*["']@cooperationai\/|import\(\s*["']@cooperationai\//.test(code))
      problems.push('bin.js still imports @cooperationai/* instead of bundling it');
  }
  if (!existsSync(join(dir, 'web', 'index.html'))) problems.push('web/index.html is missing');
  for (const skill of RELEASE_SKILLS) {
    if (!existsSync(join(dir, 'skills', skill, 'SKILL.md')))
      problems.push(`skills/${skill}/SKILL.md is missing`);
  }
  return problems;
}

/**
 * The npm dependencies of the release: the third-party runtime dependencies of the CLI and of the
 * workspace packages it bundles (first range wins; they agree in the workspace).
 */
export function releaseDependencies(
  packages: readonly { dependencies?: Record<string, string> }[],
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const pkg of packages) {
    for (const [name, range] of Object.entries(pkg.dependencies ?? {})) {
      if (name.startsWith('@cooperationai/') || range.startsWith('workspace:')) continue;
      out[name] ??= range;
    }
  }
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
}
