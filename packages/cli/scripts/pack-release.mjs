// Builds the publishable `cooperationai` package (CA-41) from the built workspace:
// one bundled bin.js (the CLI with core, adapters, server and mcp inlined), the web app, the own
// skills, a package.json with real npm dependencies only, then `npm pack`.
// Run `pnpm build` first; `pnpm release:pack` does both.
import { execSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { builtinModules } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import { build } from 'esbuild';

const cliDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(cliDir, '../..');
const out = join(cliDir, 'release');
const { checkReleaseFolder, releaseDependencies } = await import(
  new URL('../dist/index.js', import.meta.url).href
);

const fail = (message) => {
  process.stderr.write(`release: ${message}\n`);
  process.exit(1);
};
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

for (const needed of ['dist/bin.js', 'dist/web/index.html']) {
  if (!existsSync(join(cliDir, needed))) fail(`${needed} is missing; run "pnpm build" first.`);
}

// npm dependencies: those of the CLI and of every workspace package it bundles.
const cliPkg = readJson(join(cliDir, 'package.json'));
const workspacePkgs = ['core', 'adapters', 'server', 'mcp'].map((p) =>
  readJson(join(repoRoot, 'packages', p, 'package.json')),
);
const dependencies = releaseDependencies([cliPkg, ...workspacePkgs]);
const external = Object.keys(dependencies).flatMap((name) => [name, `${name}/*`]);

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const result = await build({
  absWorkingDir: cliDir,
  entryPoints: [join(cliDir, 'dist', 'bin.js')],
  outfile: join(out, 'bin.js'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  external,
  metafile: true,
  logLevel: 'warning',
  legalComments: 'none',
});

// Every import left in bin.js must be a Node built-in or a declared npm dependency.
const builtins = new Set([...builtinModules, ...builtinModules.map((m) => `node:${m}`)]);
const packageOf = (spec) =>
  spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0];
const undeclared = new Set();
for (const output of Object.values(result.metafile.outputs)) {
  for (const imp of output.imports ?? []) {
    if (!imp.external || builtins.has(imp.path)) continue;
    if (!(packageOf(imp.path) in dependencies)) undeclared.add(imp.path);
  }
}
if (undeclared.size > 0) fail(`bin.js imports undeclared packages: ${[...undeclared].join(', ')}`);

cpSync(join(cliDir, 'dist', 'web'), join(out, 'web'), { recursive: true });
const skillsDir = join(repoRoot, 'skills');
for (const name of readdirSync(skillsDir)) {
  if (existsSync(join(skillsDir, name, 'SKILL.md')))
    cpSync(join(skillsDir, name), join(out, 'skills', name), { recursive: true });
}
cpSync(join(repoRoot, 'README.md'), join(out, 'README.md'));
cpSync(join(repoRoot, 'LICENSE'), join(out, 'LICENSE'));

writeFileSync(
  join(out, 'package.json'),
  `${JSON.stringify(
    {
      name: cliPkg.name,
      version: cliPkg.version,
      description: cliPkg.description,
      license: cliPkg.license,
      type: 'module',
      engines: cliPkg.engines,
      bin: { coop: 'bin.js', cooperationai: 'bin.js' },
      files: ['bin.js', 'web', 'skills', 'README.md', 'LICENSE'],
      repository: { type: 'git', url: 'git+https://github.com/DawidJankowski00/CooperationAI.git' },
      dependencies,
    },
    null,
    2,
  )}\n`,
);

const problems = checkReleaseFolder(out);
if (problems.length > 0)
  fail(`the release folder is not publishable:\n  - ${problems.join('\n  - ')}`);

// `npm pack` writes the tarball next to the CLI package. On Windows npm is a .cmd shim, so it runs
// through the shell, as one fixed command line: nothing in it comes from outside.
const packed = execSync(`npm pack --pack-destination "${cliDir}" --json`, {
  cwd: out,
  encoding: 'utf8',
});
const [info] = JSON.parse(packed);
process.stdout.write(`${join(cliDir, info.filename)}\n`);
