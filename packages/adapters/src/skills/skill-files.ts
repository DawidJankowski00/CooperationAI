import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// The generic helpers live in the core (CA-17 needs them for skills from other sources).
export {
  hashSkill,
  hashSkillDir,
  readSkillFiles,
  skillFormatProblems,
  skillFrontMatter,
} from '@cooperationai/core';

/** CooperationAI's own skills installed into every connected project (main plan §10.1). */
export const PROJECT_SKILLS = ['coop-workflow', 'coop-plan', 'coop-skill-scout'] as const;

/**
 * The `skills/` folder of CooperationAI (one source for every tool). From `src/skills/` and from
 * `dist/skills/` of this package it is four levels up.
 */
export function ownSkillsDir(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), '../../../../skills');
}
