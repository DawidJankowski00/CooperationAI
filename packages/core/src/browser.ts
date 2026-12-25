/** Browser-safe subset of `@cooperationai/core` (zero Node.js built-in imports). */
export { authorFamily } from './agents/rules.js';
export {
  WORK_MODES,
  WORK_MODE_LABELS,
  workModePolicy,
  type WorkMode,
  type WorkModePolicy,
} from './config/work-mode.js';
export { taskOverlap } from './graph/overlaps.js';
export {
  rolePrompt,
  type PromptContext,
  type PromptLanguage,
  type Role,
} from './templates/prompts.js';
export type { Task, TaskStatus } from './tasks/schema.js';
export { planPrompt, type PlanKind, type PlanPromptContext } from './planning/prompt.js';
