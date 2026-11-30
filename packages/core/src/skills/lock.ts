import { existsSync, readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { writeFileAtomic } from '../tasks/files.js';

export const SKILLS_LOCK_FILE = '.coop/skills.lock.json';

/** One installed skill in `.coop/skills.lock.json`. */
export interface LockedSkill {
  /** `cooperationai` for the own skills, else `<owner>/<repo>`. */
  source: string;
  hash: string;
  /** Folders it was copied into, relative to the project root. */
  paths: string[];
  /** The commit a skill from another repository is pinned to. */
  commit?: string;
  /** Folder of the skill inside its repository (e.g. `skills/react-best-practices`). */
  path?: string;
  /** The skill has files that could be run (scripts); they are never run at install. */
  hasScripts?: boolean;
}

export interface SkillsLock {
  version: 1;
  skills: Record<string, LockedSkill>;
}

export function readSkillsLock(root: string): SkillsLock {
  const file = join(root, SKILLS_LOCK_FILE);
  if (!existsSync(file)) return { version: 1, skills: {} };
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as Partial<SkillsLock>;
    return { version: 1, skills: { ...(parsed.skills ?? {}) } };
  } catch {
    return { version: 1, skills: {} };
  }
}

/** Writes the lock when it changed. */
export async function writeSkillsLock(root: string, lock: SkillsLock): Promise<void> {
  const text = `${JSON.stringify(lock, null, 2)}\n`;
  const file = join(root, SKILLS_LOCK_FILE);
  if (existsSync(file) && readFileSync(file, 'utf8') === text) return;
  await mkdir(dirname(file), { recursive: true });
  await writeFileAtomic(file, text);
}
