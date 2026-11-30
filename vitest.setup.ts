import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Tests never touch the owner's real data (AGENTS.md rule 5): whatever falls back to the machine
// config folder (registry, presence) lands in a fresh temporary folder for this test file.
const base = mkdtempSync(join(tmpdir(), 'coop-test-home-'));
process.env['COOP_CONFIG_DIR'] = join(base, 'config');
process.env['APPDATA'] = join(base, 'appdata');
process.env['XDG_CONFIG_HOME'] = join(base, 'xdg');

// Tests never reach the network: the skills directory and the skill repositories point at dead
// local addresses unless a test passes its own local fakes (CA-17).
process.env['SKILLS_API_URL'] = 'http://127.0.0.1:9';
process.env['COOP_SKILLS_GIT_BASE'] = 'file:///nonexistent-coop-skills';
