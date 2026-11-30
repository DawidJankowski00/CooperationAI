import { spawn } from 'node:child_process';

/** Runs a program with arguments; resolves with its exit code. Injected so tests never toast. */
export type RunProgram = (file: string, args: string[]) => Promise<number>;

const xmlEscape = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

/** Inside a single-quoted PowerShell string only the quote itself is special. */
const psQuote = (text: string) => `'${text.replace(/'/g, "''")}'`;

/**
 * Registered Windows AppUserModelID for Windows PowerShell. Windows 10/11 silently drops toasts
 * sent with an unregistered AppId (such as `"CooperationAI"`) even though PowerShell exits 0.
 */
export const WINDOWS_TOAST_APP_ID =
  '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe';

/**
 * PowerShell script that shows a Windows toast through the built-in WinRT API (no module to
 * install). Text comes from task titles and files written by others, so it is escaped for XML
 * and for PowerShell and never interpolated as code.
 */
export function windowsToastScript(title: string, message: string): string {
  const xml =
    '<toast><visual><binding template="ToastGeneric">' +
    `<text>${xmlEscape(title)}</text><text>${xmlEscape(message)}</text>` +
    '</binding></visual></toast>';
  return [
    '$ErrorActionPreference = "Stop"',
    '[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null',
    '[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null',
    '$doc = New-Object Windows.Data.Xml.Dom.XmlDocument',
    `$doc.LoadXml(${psQuote(xml)})`,
    '$toast = New-Object Windows.UI.Notifications.ToastNotification $doc',
    `[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier(${psQuote(WINDOWS_TOAST_APP_ID)}).Show($toast)`,
  ].join('\n');
}

/** PowerShell `-EncodedCommand` takes the script as base64 of UTF-16LE text. */
export const encodePowerShell = (script: string) =>
  Buffer.from(script, 'utf16le').toString('base64');

const runProgram: RunProgram = (file, args) =>
  new Promise((resolve) => {
    const child = spawn(file, args, { stdio: 'ignore', windowsHide: true });
    child.on('error', () => resolve(1));
    child.on('close', (code) => resolve(code ?? 1));
  });

export interface ToastOptions {
  platform?: NodeJS.Platform;
  run?: RunProgram;
}

/** Shows a Windows toast; returns false (and does nothing) on other systems or on failure. */
export async function sendWindowsToast(
  title: string,
  message: string,
  options: ToastOptions = {},
): Promise<boolean> {
  if ((options.platform ?? process.platform) !== 'win32') return false;
  const code = await (options.run ?? runProgram)('powershell.exe', [
    '-NoProfile',
    '-NonInteractive',
    '-ExecutionPolicy',
    'Bypass',
    '-EncodedCommand',
    encodePowerShell(windowsToastScript(title, message)),
  ]);
  return code === 0;
}
