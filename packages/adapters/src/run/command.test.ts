import { describe, expect, it } from 'vitest';
import {
  HEADLESS_SPECS,
  STDIN_QUERY,
  UNSAFE_CMD_ARG,
  adapterSupportsHeadless,
  buildHeadlessCommand,
  headlessStatus,
} from './command.js';

describe('headless CLI command builder (CA-30)', () => {
  it('supports all five CooperationAI adapters with stdin prompt and empty permission flags by default', () => {
    expect(Object.keys(HEADLESS_SPECS).sort()).toEqual([
      'antigravity',
      'claude-code',
      'codex',
      'gemini-cli',
      'opencode',
    ]);

    expect(buildHeadlessCommand('claude-code', { prompt: 'Work on CA-01' })).toEqual({
      adapterId: 'claude-code',
      command: 'claude',
      args: ['-p', STDIN_QUERY],
      stdin: 'Work on CA-01',
    });
    expect(buildHeadlessCommand('gemini-cli', { prompt: 'Work on CA-01' })).toEqual({
      adapterId: 'gemini-cli',
      command: 'gemini',
      args: ['-p', STDIN_QUERY],
      stdin: 'Work on CA-01',
    });
    expect(buildHeadlessCommand('codex', { prompt: 'Work on CA-01' })).toEqual({
      adapterId: 'codex',
      command: 'codex',
      args: ['exec', '-'],
      stdin: 'Work on CA-01',
    });
    expect(buildHeadlessCommand('opencode', { prompt: 'Work on CA-01' })).toEqual({
      adapterId: 'opencode',
      command: 'opencode',
      args: ['run'],
      stdin: 'Work on CA-01',
    });
    expect(buildHeadlessCommand('antigravity', { prompt: 'Work on CA-01' })).toEqual({
      adapterId: 'antigravity',
      command: 'agy',
      args: ['-p'],
      stdin: 'Work on CA-01',
    });
  });

  it('passes owner-configured permission flags and supports commandOverride', () => {
    const built = buildHeadlessCommand('claude-code', {
      prompt: 'Fix tests',
      permissionFlags: ['--dangerously-skip-permissions', '--verbose'],
      commandOverride: '/tmp/fake-claude',
    });
    expect(built).toEqual({
      adapterId: 'claude-code',
      command: '/tmp/fake-claude',
      args: ['--dangerously-skip-permissions', '--verbose', '-p', STDIN_QUERY],
      stdin: 'Fix tests',
    });
  });

  it('rejects unknown adapters and control characters in permission flags', () => {
    expect(adapterSupportsHeadless('claude-code')).toBe(true);
    expect(adapterSupportsHeadless('unknown-agent')).toBe(false);
    expect(() => buildHeadlessCommand('unknown-agent', { prompt: 'hi' })).toThrow(
      /does not have a headless CLI command/,
    );
    expect(() =>
      buildHeadlessCommand('claude-code', {
        prompt: 'hi',
        permissionFlags: ['--ok\n--evil'],
      }),
    ).toThrow(/control characters/);
  });

  it('offers only commands the docs confirm, each with its doc link (CA-40)', () => {
    expect(headlessStatus('claude-code')).toEqual({ startable: true });
    expect(headlessStatus('gemini-cli')).toEqual({ startable: true });
    expect(headlessStatus('codex')).toEqual({ startable: true });
    for (const id of ['antigravity', 'opencode']) {
      const status = headlessStatus(id);
      expect(status.startable).toBe(false);
      expect(!status.startable && status.reason).toMatch(/its documentation/);
    }
    expect(headlessStatus('unknown-agent').startable).toBe(false);
    expect(headlessStatus('__proto__').startable).toBe(false);
    for (const spec of Object.values(HEADLESS_SPECS)) {
      expect(spec.docUrl).toMatch(/^https:\/\//);
    }
    // The fixed query goes through cmd.exe for .cmd shims: plain words only.
    expect(UNSAFE_CMD_ARG.test(STDIN_QUERY)).toBe(false);
  });
});
