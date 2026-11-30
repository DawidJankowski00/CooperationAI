import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface GhOptions {
  /** Environment passed to `gh` (tests put a fake `gh` first on `PATH`). */
  env?: NodeJS.ProcessEnv;
  /** Executable name or path (default: `'gh'`). */
  ghCommand?: string;
}

export type GhResult =
  { ok: true; stdout: string } | { ok: false; kind: 'not_installed' | 'failed'; reason: string };

const NOT_INSTALLED =
  'GitHub CLI (`gh`) was not found on PATH. Install it and run `gh auth login`.';

/** Resolves an executable on `env.PATH` without invoking a shell. */
export function resolveExecutable(command: string, env: NodeJS.ProcessEnv): string | null {
  if (command.includes('/') || command.includes('\\')) {
    return existsSync(command) ? command : null;
  }
  const pathValue = env['PATH'] ?? env['Path'] ?? '';
  const dirs = pathValue.split(delimiter).filter(Boolean);
  const extensions = process.platform === 'win32' ? ['.exe', '.cmd', '.bat', ''] : [''];
  for (const dir of dirs) {
    for (const ext of extensions) {
      const candidate = join(dir, command.endsWith(ext) ? command : `${command}${ext}`);
      if (existsSync(candidate)) return candidate;
    }
  }
  return null;
}

/**
 * Runs the owner's `gh` in the project folder, without a shell for `gh.exe`. A `.cmd` / `.bat`
 * shim has to go through `cmd.exe`, which reads `"`, `%`, `!`, `^`, `&`, `|`, `<`, `>` and line
 * breaks itself: such an argument is refused there rather than passed on.
 */
export async function runGh(
  projectRoot: string,
  args: readonly string[],
  options: GhOptions = {},
): Promise<GhResult> {
  const env = options.env ?? process.env;
  const resolved = resolveExecutable(options.ghCommand ?? 'gh', env);
  if (!resolved) return { ok: false, kind: 'not_installed', reason: NOT_INSTALLED };
  const isBatch = process.platform === 'win32' && /\.(cmd|bat)$/i.test(resolved);
  const unsafe = isBatch ? args.find((a) => /["%!^&|<>\r\n]/.test(a)) : undefined;
  if (unsafe !== undefined)
    return {
      ok: false,
      kind: 'failed',
      reason: `gh is a batch file (${resolved}); refusing to pass "${unsafe}" through cmd.exe.`,
    };
  const execPath = isBatch ? (env['ComSpec'] ?? 'cmd.exe') : resolved;
  const execArgs = isBatch ? ['/d', '/c', resolved, ...args] : [...args];
  try {
    const result = await execFileAsync(execPath, execArgs, {
      cwd: projectRoot,
      env,
      encoding: 'utf8',
      windowsHide: true,
      maxBuffer: 10 * 1024 * 1024,
    });
    return { ok: true, stdout: result.stdout };
  } catch (error) {
    const err = error as NodeJS.ErrnoException & { stderr?: string };
    if (err.code === 'ENOENT') return { ok: false, kind: 'not_installed', reason: NOT_INSTALLED };
    return {
      ok: false,
      kind: 'failed',
      reason: err.stderr?.trim() || err.message || String(error),
    };
  }
}
