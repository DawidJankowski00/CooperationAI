import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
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
 * The `skills/` folder of CooperationAI (one source for every tool). In the published package
 * (CA-41) the code is bundled into `bin.js` with `skills/` next to it; in the repository, from
 * `src/skills/` and `dist/skills/` of this package, it is four levels up.
 */
export function ownSkillsDir(here: string = dirname(fileURLToPath(import.meta.url))): string {
  const bundled = resolve(here, 'skills');
  if (existsSync(join(bundled, PROJECT_SKILLS[0], 'SKILL.md'))) return bundled;
  return resolve(here, '../../../../skills');
}
