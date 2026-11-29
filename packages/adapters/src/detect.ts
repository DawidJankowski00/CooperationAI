import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { onPath } from '@cooperationai/core';
import { ADAPTERS } from './adapters.js';
import type { AgentAdapter } from './types.js';

export interface DetectOptions {
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  /** The home folder (tests pass a temporary one). */
  home?: string;
}

export interface Detected {
  adapter: AgentAdapter;
  /** How it was found: `command claude`, `~/AppData/Local/agy/bin/agy.exe`, `config folder ~/.codex`. */
  how: string;
}

/** How one adapter's tool is installed here, or null. */
export function detectAdapter(adapter: AgentAdapter, options: DetectOptions = {}): string | null {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const home = options.home ?? homedir();
  const command = adapter.commands.find((c) => onPath(c, env, platform));
  if (command) return `command ${command}`;
  const paths = adapter.installPaths[platform] ?? adapter.installPaths.default ?? [];
  const path = paths.find((p) => existsSync(join(home, p)));
  if (path) return `~/${path}`;
  const dir = adapter.configDirs.find((p) => existsSync(join(home, p)));
  return dir ? `config folder ~/${dir}` : null;
}

/** The agent tools installed on this machine (command on PATH, a known install folder, or its user config folder). */
export function detectAdapters(options: DetectOptions = {}): Detected[] {
  return ADAPTERS.flatMap((adapter) => {
    const how = detectAdapter(adapter, options);
    return how ? [{ adapter, how }] : [];
  });
}
