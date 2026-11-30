/**
 * Desktop / local app deep-link builder per adapter (CA-36, main plan §13).
 *
 * Every entry was checked against the tool's official documentation on 2026-11-30 (never guessed):
 * - `claude-code`: https://code.claude.com/docs/en/deep-links — documents
 *   `claude-cli://open?q=<encoded-prompt>&cwd=<encoded-absolute-path>` (pre-fills the prompt in
 *   that folder without auto-sending; `q` up to 5,000 chars, `cwd` must be an absolute local path).
 * - `gemini-cli`: https://geminicli.com/docs/ — terminal CLI only; no desktop app URL scheme.
 * - `antigravity`: https://antigravity.google/docs — only `antigravity://auth` (OAuth callback)
 *   is documented; no prompt deep-link scheme.
 * - `codex`: https://developers.openai.com/codex — no officially documented prompt deep-link scheme.
 * - `opencode`: https://opencode.ai/docs — OpenCode 2 removed native `opencode://new-session`
 *   prompt handling (only `opencode://console/authorized` is handled natively).
 *
 * Pure browser-safe module (no Node built-ins), re-exported from `@cooperationai/adapters/browser`.
 */

/** Conservative maximum length for a generated deep-link URL across browsers and OS handlers. */
export const MAX_DEEP_LINK_LENGTH = 4000;

const ABSOLUTE_LOCAL_PATH = /^([A-Za-z]:[\\/]|\/)/;

export interface DesktopDeepLinkSpec {
  readonly adapterId: string;
  /** Custom URL scheme without `://`, e.g. `'claude-cli'`. */
  readonly scheme: string;
  /** Official documentation URL this scheme was checked against. */
  readonly docUrl: string;
  /** Maximum full URL length before falling back to Copy prompt. */
  readonly maxLength: number;
  /** Builds the URL-encoded deep link for `prompt` and an optional absolute workspace `folder`. */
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
    scheme: 'claude-cli',
    docUrl: 'https://code.claude.com/docs/en/deep-links',
    maxLength: MAX_DEEP_LINK_LENGTH,
    build: (prompt, folder) => {
      const q = encodeURIComponent(prompt);
      const trimmedFolder = folder?.trim() ?? '';
      const cwdPart =
        trimmedFolder && ABSOLUTE_LOCAL_PATH.test(trimmedFolder)
          ? `&cwd=${encodeURIComponent(trimmedFolder)}`
          : '';
      return `claude-cli://open?q=${q}${cwdPart}`;
    },
  },
  'gemini-cli': null,
  antigravity: null,
  codex: null,
  opencode: null,
};

/** True when `adapterId` has a documented desktop/app deep-link scheme for prompts. */
export function adapterSupportsDeepLink(adapterId: string): boolean {
  const key = adapterId.trim().toLowerCase();
  return DESKTOP_DEEP_LINKS[key] !== undefined && DESKTOP_DEEP_LINKS[key] !== null;
}

/**
 * Builds a URL-encoded app deep link for `adapterId` and `prompt`.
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
