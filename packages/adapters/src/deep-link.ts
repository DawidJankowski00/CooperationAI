/**
 * Desktop app deep-link builder per adapter (CA-36, main plan §13).
 *
 * Every entry was checked against the tool's official documentation on 2026-11-30 (never guessed):
 * - `claude-code`: Claude Desktop documents `claude://code/new?q=<prompt>&folder=<folder>`
 *   (and `claude://claude.ai/new?q=<prompt>`), pre-filling the input without auto-sending.
 * - `gemini-cli`: terminal CLI only; no desktop app URL scheme.
 * - `antigravity`: only `antigravity://auth` (OAuth callback) is documented; no prompt deep link.
 * - `codex`: no officially documented prompt deep-link scheme.
 * - `opencode`: OpenCode 2 removed native `opencode://new-session` prompt handling.
 *
 * Pure browser-safe module (no Node built-ins), re-exported from `@cooperationai/adapters/browser`.
 */

/** Conservative maximum length for a generated deep-link URL across browsers and OS handlers. */
export const MAX_DEEP_LINK_LENGTH = 4000;

export interface DesktopDeepLinkSpec {
  readonly adapterId: string;
  /** Custom URL scheme without `://`, e.g. `'claude'`. */
  readonly scheme: string;
  /** Maximum full URL length before falling back to Copy prompt. */
  readonly maxLength: number;
  /** Builds the URL-encoded deep link for `prompt` and an optional workspace `folder`. */
  readonly build: (prompt: string, folder?: string | null) => string;
}

export type DeepLinkResult =
  | { readonly ok: true; readonly url: string; readonly scheme: string }
  | {
      readonly ok: false;
      readonly reason: 'unsupported' | 'empty' | 'too_long';
      readonly maxLength?: number;
    };

export const DESKTOP_DEEP_LINKS: Readonly<Record<string, DesktopDeepLinkSpec | null>> = {
  'claude-code': {
    adapterId: 'claude-code',
    scheme: 'claude',
    maxLength: MAX_DEEP_LINK_LENGTH,
    build: (prompt, folder) => {
      const q = encodeURIComponent(prompt);
      const trimmedFolder = folder?.trim();
      const folderPart = trimmedFolder ? `&folder=${encodeURIComponent(trimmedFolder)}` : '';
      return `claude://code/new?q=${q}${folderPart}`;
    },
  },
  'gemini-cli': null,
  antigravity: null,
  codex: null,
  opencode: null,
};

/** True when `adapterId` has a documented desktop app deep-link scheme for prompts. */
export function adapterSupportsDeepLink(adapterId: string): boolean {
  const key = adapterId.trim().toLowerCase();
  return DESKTOP_DEEP_LINKS[key] !== undefined && DESKTOP_DEEP_LINKS[key] !== null;
}

/**
 * Builds a URL-encoded desktop app deep link for `adapterId` and `prompt`.
 * Returns `{ ok: false, reason: 'too_long' }` when the encoded URL exceeds the length limit so the
 * caller can fall back to "Copy prompt".
 */
export function buildDesktopDeepLink(
  adapterId: string,
  prompt: string,
  options: { folder?: string | null; maxLength?: number } = {},
): DeepLinkResult {
  const key = adapterId.trim().toLowerCase();
  const spec = DESKTOP_DEEP_LINKS[key];
  if (!spec) return { ok: false, reason: 'unsupported' };
  if (prompt.trim() === '') return { ok: false, reason: 'empty' };

  const url = spec.build(prompt, options.folder);
  const limit = options.maxLength ?? spec.maxLength;
  if (url.length > limit) {
    return { ok: false, reason: 'too_long', maxLength: limit };
  }
  return { ok: true, url, scheme: spec.scheme };
}
