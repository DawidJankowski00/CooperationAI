import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { getConfigDir } from '@cooperationai/core';
import { encodePowerShell } from '@cooperationai/server';
import { binPath } from './app.js';
import { CliError, EXIT } from './io.js';

/** Overrides the desktop folder; the tests always set it, so they never touch the real desktop. */
export const DESKTOP_DIR_ENV = 'COOP_DESKTOP_DIR';
const NAME = 'CooperationAI.lnk';
const MARKER = 'CooperationAI (coop shortcut)';

/** Values reach the script through the environment, so no path is ever read as code. */
const SCRIPT = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$desktop = $env:COOP_LNK_DESKTOP
if (-not $desktop) { $desktop = [Environment]::GetFolderPath('Desktop') }
$path = Join-Path $desktop $env:COOP_LNK_NAME
$there = Test-Path -LiteralPath $path
$shell = New-Object -ComObject WScript.Shell
$link = $shell.CreateShortcut($path)
$result = 'none'
if ($there -and $link.Description -ne $env:COOP_LNK_MARKER) { $result = 'foreign' }
elseif ($env:COOP_LNK_ACTION -eq 'remove') {
  if ($there) { Remove-Item -LiteralPath $path; $result = 'removed' }
} else {
  $link.TargetPath = $env:COOP_LNK_TARGET
  $link.Arguments = $env:COOP_LNK_ARGS
  $link.WorkingDirectory = $env:COOP_LNK_CWD
  $link.IconLocation = $env:COOP_LNK_ICON
  $link.Description = $env:COOP_LNK_MARKER
  $link.WindowStyle = 7
  $link.Save()
  $result = 'created'
}
@{ result = $result; path = $path } | ConvertTo-Json -Compress
`;

export interface ShortcutOptions {
  env: NodeJS.ProcessEnv;
  remove?: boolean;
  platform?: NodeJS.Platform;
  /** The script the shortcut starts (default: this installation). */
  bin?: string;
}

export interface ShortcutReport {
  result: 'created' | 'removed' | 'none';
  path: string;
}

/** Creates or removes the desktop shortcut that opens the app (Windows, CA-49). */
export async function desktopShortcut(options: ShortcutOptions): Promise<ShortcutReport> {
  if ((options.platform ?? process.platform) !== 'win32')
    throw new CliError(
      EXIT.refused,
      'Desktop shortcuts are made on Windows only. "coop app" opens the app on every system.',
    );
  const bin = options.bin ?? binPath();
  if (!options.remove && /[\\/]_npx[\\/]/.test(bin))
    throw new CliError(
      EXIT.refused,
      'npx keeps the program in a temporary folder. Install it first: npm install -g cooperationai, then coop shortcut.',
    );
  if (!options.remove && !existsSync(bin))
    throw new CliError(EXIT.refused, `${bin} is missing: build or install cooperationai first.`);
  const configDir = getConfigDir({ env: options.env });
  const icon = join(configDir, 'cooperationai.ico');
  if (!options.remove) {
    mkdirSync(configDir, { recursive: true });
    writeFileSync(icon, appIcon());
  }
  const powershell = join(
    process.env['SystemRoot'] ?? 'C:\\Windows',
    'System32\\WindowsPowerShell\\v1.0\\powershell.exe',
  );
  let out: string;
  try {
    const { stdout } = await promisify(execFile)(
      powershell,
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encodePowerShell(SCRIPT)],
      {
        windowsHide: true,
        encoding: 'utf8',
        timeout: 60_000,
        env: {
          ...process.env,
          COOP_LNK_ACTION: options.remove ? 'remove' : 'create',
          COOP_LNK_DESKTOP: options.env[DESKTOP_DIR_ENV] ?? '',
          COOP_LNK_NAME: NAME,
          COOP_LNK_MARKER: MARKER,
          COOP_LNK_TARGET: process.execPath,
          COOP_LNK_ARGS: `"${bin}" app`,
          COOP_LNK_CWD: homedir(),
          COOP_LNK_ICON: `${icon},0`,
        },
      },
    );
    out = stdout;
  } catch (error) {
    const { stderr, message } = error as { stderr?: string; message: string };
    throw new CliError(EXIT.refused, `Windows did not change the shortcut: ${stderr || message}`);
  }
  const report = JSON.parse(out.trim()) as { result: string; path: string };
  if (report.result === 'foreign')
    throw new CliError(
      EXIT.refused,
      `${report.path} was not made by CooperationAI: it was left as it is. Rename it and try again.`,
    );
  return report as ShortcutReport;
}

/** The icon of the shortcut: three linked dots on a blue tile, 48×48, as an .ico file. */
export function appIcon(): Buffer {
  const size = 48;
  const dots: [number, number][] = [
    [24, 13],
    [12, 34],
    [36, 34],
  ];
  const toLine = (x: number, y: number, [ax, ay]: [number, number], [bx, by]: [number, number]) => {
    const [dx, dy] = [bx - ax, by - ay];
    const s = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - ax - s * dx, y - ay - s * dy);
  };
  const pixels = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const corner = Math.hypot(Math.max(10 - x, x - 37, 0), Math.max(10 - y, y - 37, 0));
      if (corner > 10) continue;
      const white =
        dots.some(([dx, dy]) => Math.hypot(x - dx, y - dy) <= 6) ||
        dots.some((dot, i) => toLine(x, y, dot, dots[(i + 1) % 3] ?? dot) <= 1.5);
      // Rows of a bitmap go from the bottom up, colours as blue, green, red, alpha.
      pixels.set(
        white ? [255, 255, 255, 255] : [235, 99, 37, 255],
        ((size - 1 - y) * size + x) * 4,
      );
    }
  }
  const mask = Buffer.alloc(size * 8);
  const header = Buffer.alloc(22);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  header.set([size, size, 0, 0], 6);
  header.writeUInt16LE(1, 10);
  header.writeUInt16LE(32, 12);
  header.writeUInt32LE(40 + pixels.length + mask.length, 14);
  header.writeUInt32LE(22, 18);
  const info = Buffer.alloc(40);
  info.writeUInt32LE(40, 0);
  info.writeInt32LE(size, 4);
  info.writeInt32LE(size * 2, 8);
  info.writeUInt16LE(1, 12);
  info.writeUInt16LE(32, 14);
  info.writeUInt32LE(pixels.length + mask.length, 20);
  return Buffer.concat([header, info, pixels, mask]);
}
