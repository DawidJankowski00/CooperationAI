import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Io } from './io.js';
import { run } from './run.js';

/** Test helper: a temporary git repository connected to CooperationAI. */
export interface TestProject {
  root: string;
  task(id: string, fields?: Record<string, string>, body?: string): string;
  write(path: string, text: string): void;
  coop(...args: string[]): Promise<{ code: number; out: string; err: string }>;
  coopIn(cwd: string, ...args: string[]): Promise<{ code: number; out: string; err: string }>;
  git(...args: string[]): string;
  remove(): void;
}

export const NOW = new Date('2026-11-29T12:00:00Z');

export function testProject(
  config: Record<string, unknown> = {},
  name = 'demo',
  extraEnv: NodeJS.ProcessEnv = {},
): TestProject {
  const base = mkdtempSync(join(tmpdir(), 'coop-cli-'));
  const root = join(base, name);
  mkdirSync(join(root, '.coop', 'tasks'), { recursive: true });
  const write = (path: string, text: string) => {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), text, 'utf8');
  };
  write(
    '.coop/config.json',
    JSON.stringify(
      { prefix: 'CA', tasksDir: '.coop/tasks', planFile: '.coop/plan.md', ...config },
      null,
      2,
    ),
  );
  const git = (...args: string[]) =>
    execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');
  write('README.md', '# demo\n');
  git('add', 'README.md');
  git('commit', '-q', '-m', 'init');

  const coopIn = async (cwd: string, ...args: string[]) => {
    let out = '';
    let err = '';
    const io: Io = {
      cwd,
      env: {
        HOME: join(base, 'fake-home'),
        USERPROFILE: join(base, 'fake-home'),
        COOP_CONFIG_DIR: join(base, 'fake-config'),
        COOP_DESKTOP_DIR: join(base, 'fake-desktop'),
        PATH: '',
        ...extraEnv,
      },
      stdout: (t) => (out += t),
      stderr: (t) => (err += t),
      now: () => NOW,
    };
    const code = await run(args, io);
    return { code, out, err };
  };

  return {
    root,
    write,
    git,
    task(id, fields = {}, body = '') {
      const front = { title: `Task ${id}`, status: 'todo', estimate: '1d', ...fields };
      const text = [
        '---',
        `id: ${id}`,
        ...Object.entries(front).map(([k, v]) => `${k}: ${v}`),
        '---',
        '',
        `# ${id}`,
        '',
        body,
      ].join('\n');
      const file = `.coop/tasks/${id}-task.md`;
      write(file, text);
      return join(root, file);
    },
    coop: (...args) => coopIn(root, ...args),
    coopIn,
    remove: () => rmSync(base, { recursive: true, force: true }),
  };
}
