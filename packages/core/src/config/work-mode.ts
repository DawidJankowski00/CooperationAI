/**
 * Work modes (CA-46): how strict the work on a project is, chosen by the owner per project
 * (`workMode` in `.coop/config.json`). Everything a mode changes is in one table, so no other
 * module compares mode names. Browser-safe: no Node.js imports.
 */
export const WORK_MODES = ['safe', 'no_tests', 'turbo_auto', 'turbo', 'turbo_plus'] as const;
export type WorkMode = (typeof WORK_MODES)[number];

export interface WorkModePolicy {
  /** Whether agents run tests, and whether the project's checks run before a merge. */
  tests: 'required' | 'agent' | 'never';
  /** Whether a model of another family reviews every task. */
  review: boolean;
  /** Whether a task handed in is merged at once, without the owner. */
  autoMerge: boolean;
}

const POLICIES: Readonly<Record<WorkMode, WorkModePolicy>> = {
  safe: { tests: 'required', review: true, autoMerge: false },
  no_tests: { tests: 'never', review: true, autoMerge: false },
  turbo_auto: { tests: 'agent', review: false, autoMerge: false },
  turbo: { tests: 'never', review: false, autoMerge: false },
  turbo_plus: { tests: 'never', review: false, autoMerge: true },
};

export function workModePolicy(mode: WorkMode): WorkModePolicy {
  return POLICIES[mode];
}

export function isWorkMode(value: string): value is WorkMode {
  return (WORK_MODES as readonly string[]).includes(value);
}

/** Mode names as people read them; the same in every language. */
export const WORK_MODE_LABELS: Readonly<Record<WorkMode, string>> = {
  safe: 'Safe',
  no_tests: 'No tests',
  turbo_auto: 'Turbo auto',
  turbo: 'Turbo',
  turbo_plus: 'Turbo plus',
};

type NoteRole = 'author' | 'reviewer' | 'repair';

const NOTES = {
  en: {
    head: (label: string) =>
      `**Work mode: ${label}** (chosen by the owner; it wins over the rules about tests, sabotage proofs and reviews).`,
    noTests:
      "Do not run tests, sabotage proofs or the project's checks: they load this computer. Still write the tests the task needs, and say in the log that they were not run.",
    noTestsReview: 'Do not run tests or checks, and repeat no sabotage: review by reading.',
    ownTests:
      'You decide whether to run tests and which: prefer the few that cover your change. Say in the log what you ran and what you did not.',
    noReview: 'Nobody reviews this task: read your own diff once more before you hand it in.',
    autoMerge:
      'Handing in merges your branch into the main checkout at once and removes the worktree: commit everything first. You still never merge or push yourself.',
  },
  pl: {
    head: (label: string) =>
      `**Tryb pracy: ${label}** (wybrany przez właściciela; ma pierwszeństwo przed zasadami o testach, sabotażu i review).`,
    noTests:
      'Nie uruchamiaj testów, dowodów sabotażu ani sprawdzeń projektu: obciążają ten komputer. Testy potrzebne w zadaniu i tak napisz, a w logu podaj, że nie były uruchomione.',
    noTestsReview:
      'Nie uruchamiaj testów ani sprawdzeń i nie powtarzaj sabotażu: sprawdzaj, czytając kod.',
    ownTests:
      'Sam decydujesz, czy uruchomić testy i które: wybieraj te nieliczne, które obejmują Twoją zmianę. W logu podaj, co uruchomiłeś, a czego nie.',
    noReview: 'Nikt nie przegląda tego zadania: przed oddaniem przeczytaj jeszcze raz własny diff.',
    autoMerge:
      'Oddanie zadania od razu scala Twoją gałąź z głównym checkoutem i usuwa worktree: najpierw zatwierdź wszystko w commicie. Sam nadal nigdy nie scalasz ani nie wypychasz.',
  },
} as const;

/** What a mode asks of an agent in one role; null in `safe`, where the rules file says it all. */
export function workModeNote(
  mode: WorkMode,
  role: NoteRole,
  language: 'en' | 'pl' = 'en',
): string | null {
  if (mode === 'safe') return null;
  const t = NOTES[language];
  const policy = workModePolicy(mode);
  const lines: string[] = [t.head(WORK_MODE_LABELS[mode])];
  if (policy.tests === 'never') lines.push(role === 'reviewer' ? t.noTestsReview : t.noTests);
  if (policy.tests === 'agent') lines.push(t.ownTests);
  if (role !== 'reviewer') {
    if (!policy.review) lines.push(t.noReview);
    if (policy.autoMerge) lines.push(t.autoMerge);
  }
  return lines.join(' ');
}
