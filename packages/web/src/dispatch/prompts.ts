import {
  authorFamily,
  rolePrompt,
  taskOverlap,
  type PromptContext,
  type PromptLanguage,
  type Role,
  type Task,
} from '@cooperationai/core/browser';

export interface AdapterOption {
  id: string;
  label: string;
  defaultFamily: string;
}

/** The five agent tools supported by CooperationAI (main plan §8). */
export const DISPATCH_ADAPTERS: readonly AdapterOption[] = [
  { id: 'claude-code', label: 'Claude Code', defaultFamily: 'claude' },
  { id: 'gemini-cli', label: 'Gemini CLI', defaultFamily: 'gemini' },
  { id: 'antigravity', label: 'Antigravity', defaultFamily: 'gemini' },
  { id: 'codex', label: 'Codex', defaultFamily: 'gpt' },
  { id: 'opencode', label: 'OpenCode', defaultFamily: 'claude' },
];

export interface AssignmentCheck {
  /** Non-null when assigning a reviewer whose model family matches the author's family. */
  familyConflict: { authorFamily: string; reviewerFamily: string } | null;
  /** Overlapping file globs against other active or selected tasks. */
  fileOverlaps: { otherId: string; pairs: [string, string][] }[];
}

/** Checks a proposed task + role + agent family pairing against the family and file-overlap rules. */
export function checkAssignmentRules(
  task: Pick<Task, 'id' | 'author' | 'author_family' | 'files'> & {
    reviewer_family?: string | null;
  },
  role: Role,
  agentFamily: string,
  otherTasks: readonly Pick<Task, 'id' | 'files'>[],
): AssignmentCheck {
  const authFam = authorFamily(task);
  const famLower = agentFamily.trim().toLowerCase();
  const reservedReviewerFam = task.reviewer_family?.trim().toLowerCase() || null;
  const familyConflict =
    role === 'reviewer' && authFam !== null && famLower !== '' && authFam.toLowerCase() === famLower
      ? { authorFamily: authFam, reviewerFamily: famLower }
      : role === 'author' &&
          reservedReviewerFam !== null &&
          famLower !== '' &&
          reservedReviewerFam === famLower
        ? { authorFamily: famLower, reviewerFamily: reservedReviewerFam }
        : null;

  const fileOverlaps: AssignmentCheck['fileOverlaps'] = [];
  if (role === 'author') {
    for (const other of otherTasks) {
      if (other.id === task.id) continue;
      const pairs = taskOverlap(task, other);
      if (pairs.length > 0) fileOverlaps.push({ otherId: other.id, pairs });
    }
  }
  return { familyConflict, fileOverlaps };
}

/** Builds a ready-to-paste prompt for one adapter, role, and language. */
export function buildAdapterPrompt(
  role: Role,
  language: PromptLanguage,
  ctx: PromptContext,
): string {
  return rolePrompt(role, language, ctx);
}
