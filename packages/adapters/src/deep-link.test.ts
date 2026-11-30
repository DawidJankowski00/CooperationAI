import { describe, expect, it } from 'vitest';
import { ADAPTERS } from './adapters.js';
import {
  DESKTOP_DEEP_LINKS,
  MAX_DEEP_LINK_LENGTH,
  adapterSupportsDeepLink,
  buildDesktopDeepLink,
} from './deep-link.js';

describe('desktop app deep links (CA-36)', () => {
  it('declares explicit deep-link support (or null) for every known adapter', () => {
    for (const adapter of ADAPTERS) {
      expect(Object.hasOwn(DESKTOP_DEEP_LINKS, adapter.id)).toBe(true);
    }
    expect(adapterSupportsDeepLink('claude-code')).toBe(true);
    expect(DESKTOP_DEEP_LINKS['claude-code']?.docUrl).toBe(
      'https://code.claude.com/docs/en/deep-links',
    );
    expect(adapterSupportsDeepLink('gemini-cli')).toBe(false);
    expect(adapterSupportsDeepLink('antigravity')).toBe(false);
    expect(adapterSupportsDeepLink('codex')).toBe(false);
    expect(adapterSupportsDeepLink('opencode')).toBe(false);
    expect(adapterSupportsDeepLink('unknown')).toBe(false);
  });

  it('produces the exact expected URL-encoded link for spaces, quotes, and non-ASCII letters (DoD)', () => {
    const prompt = `Zrób "CA-36" z żółcią & 'testem' — 100%`;
    const result = buildDesktopDeepLink('claude-code', prompt, {
      folder: 'C:\\dev\\CooperationAI-wt\\CA-36',
    });
    expect(result).toEqual({
      ok: true,
      scheme: 'claude-cli',
      url:
        'claude-cli://open?q=' +
        'Zr%C3%B3b%20%22CA-36%22%20z%20%C5%BC%C3%B3%C5%82ci%C4%85%20%26%20' +
        "'testem'%20%E2%80%94%20100%25" +
        '&cwd=C%3A%5Cdev%5CCooperationAI-wt%5CCA-36',
    });
  });

  it('omits cwd when folder is absent or relative, and rejects empty prompts', () => {
    expect(buildDesktopDeepLink('claude-code', 'Hello world')).toEqual({
      ok: true,
      scheme: 'claude-cli',
      url: 'claude-cli://open?q=Hello%20world',
    });
    expect(buildDesktopDeepLink('claude-code', 'Hello world', { folder: 'relative/path' })).toEqual(
      {
        ok: true,
        scheme: 'claude-cli',
        url: 'claude-cli://open?q=Hello%20world',
      },
    );
    expect(buildDesktopDeepLink('claude-code', '   ')).toEqual({
      ok: false,
      reason: 'empty',
    });
  });

  it('falls back with too_long when the encoded URL exceeds the length limit', () => {
    const huge = 'a'.repeat(MAX_DEEP_LINK_LENGTH);
    expect(buildDesktopDeepLink('claude-code', huge)).toEqual({
      ok: false,
      reason: 'too_long',
      maxLength: MAX_DEEP_LINK_LENGTH,
    });
    expect(buildDesktopDeepLink('claude-code', 'short prompt', { maxLength: 10 })).toEqual({
      ok: false,
      reason: 'too_long',
      maxLength: 10,
    });
  });

  it('returns unsupported for adapters without a documented prompt scheme', () => {
    for (const id of ['gemini-cli', 'antigravity', 'codex', 'opencode']) {
      expect(buildDesktopDeepLink(id, 'Work on CA-01')).toEqual({
        ok: false,
        reason: 'unsupported',
      });
    }
  });
});
