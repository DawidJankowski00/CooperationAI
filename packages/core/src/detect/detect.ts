import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { delimiter, join } from 'node:path';

/** Folders that never say anything about the project's own stack. */
const SKIP = new Set([
  'node_modules',
  '.git',
  '.coop',
  'dist',
  'build',
  'bin',
  'obj',
  'target',
  '.venv',
  'venv',
  'vendor',
]);

/**
 * File names (lower case) in the project's top four folder levels (enough for
 * src/<area>/<Project>/), and the paths of every package.json among them (workspaces).
 */
function listFiles(root: string, depth = 4): { names: Set<string>; packageJsons: string[] } {
  const names = new Set<string>();
  const packageJsons: string[] = [];
  const walk = (dir: string, level: number) => {
    let entries: string[];
    try {
      entries = readdirSync(dir);
    } catch {
      return;
    }
    for (const name of entries) {
      if (SKIP.has(name)) continue;
      const path = join(dir, name);
      let isDir: boolean;
      try {
        isDir = statSync(path).isDirectory();
      } catch {
        continue;
      }
      if (isDir) {
        if (level < depth) walk(path, level + 1);
      } else {
        names.add(name.toLowerCase());
        if (name === 'package.json') packageJsons.push(path);
      }
    }
  };
  walk(root, 1);
  return { names, packageJsons };
}

function readJson(path: string): Record<string, unknown> | null {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** Dependencies of package.json that name a stack worth showing, and the label they get. */
const NODE_PACKAGES: Record<string, string> = {
  typescript: 'TypeScript',
  react: 'React',
  vue: 'Vue',
  svelte: 'Svelte',
  '@angular/core': 'Angular',
  next: 'Next.js',
  vite: 'Vite',
  express: 'Express',
  fastify: 'Fastify',
  electron: 'Electron',
  vitest: 'Vitest',
  jest: 'Jest',
  '@playwright/test': 'Playwright',
  tailwindcss: 'Tailwind CSS',
};

/**
 * The technologies a project uses, from its package and project files, Dockerfiles and CI
 * configuration (top four folder levels; dependency folders are skipped). Sorted, no duplicates.
 */
export function detectStack(root: string): string[] {
  const { names: files, packageJsons } = listFiles(root);
  const stack = new Set<string>();
  const has = (name: string) => files.has(name);
  const any = (test: (name: string) => boolean) => [...files].some(test);

  if (packageJsons.length > 0) {
    stack.add('Node.js');
    // Every package.json counts: in a monorepo the app's dependencies live in its workspace.
    for (const file of packageJsons) {
      const pkg = readJson(file);
      const deps = {
        ...(pkg?.['dependencies'] as object),
        ...(pkg?.['devDependencies'] as object),
      };
      for (const [dep, label] of Object.entries(NODE_PACKAGES)) if (dep in deps) stack.add(label);
    }
    const pkg = readJson(join(root, 'package.json'));
    const manager =
      typeof pkg?.['packageManager'] === 'string' ? (pkg['packageManager'] as string) : '';
    if (has('pnpm-lock.yaml') || manager.startsWith('pnpm')) stack.add('pnpm');
    else if (has('yarn.lock') || manager.startsWith('yarn')) stack.add('Yarn');
    else if (has('bun.lockb') || has('bun.lock')) stack.add('Bun');
    else if (has('package-lock.json')) stack.add('npm');
  }
  if (has('tsconfig.json')) stack.add('TypeScript');
  if (any((n) => n.endsWith('.csproj') || n.endsWith('.sln') || n.endsWith('.slnx')))
    stack.add('.NET');
  if (any((n) => n.endsWith('.fsproj'))) stack.add('F#');
  if (has('pyproject.toml') || has('requirements.txt') || has('setup.py')) stack.add('Python');
  if (has('go.mod')) stack.add('Go');
  if (has('cargo.toml')) stack.add('Rust');
  if (has('pom.xml')) stack.add('Java (Maven)');
  if (has('build.gradle') || has('build.gradle.kts')) stack.add('Gradle');
  if (has('composer.json')) stack.add('PHP');
  if (has('gemfile')) stack.add('Ruby');
  if (has('dockerfile') || any((n) => n.endsWith('.dockerfile'))) stack.add('Docker');
  if (any((n) => /^(docker-)?compose(\.[\w-]+)?\.ya?ml$/.test(n))) stack.add('Docker Compose');
  if (any((n) => n.startsWith('playwright.config.'))) stack.add('Playwright');
  if (existsSync(join(root, '.github', 'workflows'))) stack.add('GitHub Actions');
  if (has('.gitlab-ci.yml')) stack.add('GitLab CI');
  if (has('azure-pipelines.yml')) stack.add('Azure Pipelines');
  return [...stack].sort((a, b) => a.localeCompare(b));
}

/** Agent tools and the commands that show they are installed (CA-14 replaces this with adapters). */
export const AGENT_COMMANDS: Readonly<Record<string, readonly string[]>> = {
  'claude-code': ['claude'],
  'gemini-cli': ['gemini'],
  antigravity: ['antigravity', 'agy'],
  codex: ['codex'],
  opencode: ['opencode'],
};

/** Whether a command is on PATH (with the Windows extensions in PATHEXT). */
export function onPath(
  command: string,
  env: NodeJS.ProcessEnv = process.env,
  platform = process.platform,
): boolean {
  const dirs = (env['PATH'] ?? env['Path'] ?? '')
    .split(platform === 'win32' ? ';' : delimiter)
    .filter(Boolean);
  const extensions =
    platform === 'win32' ? ['', ...(env['PATHEXT'] ?? '.COM;.EXE;.BAT;.CMD').split(';')] : [''];
  return dirs.some((dir) =>
    extensions.some(
      (ext) =>
        existsSync(join(dir, command + ext.toLowerCase())) || existsSync(join(dir, command + ext)),
    ),
  );
}

/** The agent tools whose command is on PATH. Desktop apps without a command are not seen yet. */
export function detectAgentTools(
  env: NodeJS.ProcessEnv = process.env,
  platform = process.platform,
): string[] {
  return Object.entries(AGENT_COMMANDS)
    .filter(([, commands]) => commands.some((c) => onPath(c, env, platform)))
    .map(([tool]) => tool);
}
