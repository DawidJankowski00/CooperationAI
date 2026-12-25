import { workModeNote, type WorkMode } from '../config/work-mode.js';
import { NEVER_BREAK, RULES_FILE } from './rules.js';

export type Role = 'author' | 'reviewer' | 'repair';
export type PromptLanguage = 'en' | 'pl';

export interface PromptContext {
  /** The agent the prompt is for, e.g. antigravity. */
  agent: string;
  /** Its model family, e.g. gemini. */
  family: string;
  taskId: string;
  taskTitle: string;
  /** Absolute path of the main checkout. */
  projectRoot: string;
  /** The task's worktree, when it has one already. */
  worktree?: string | null;
  /** The project's work mode (CA-46); `safe` when missing. */
  workMode?: WorkMode;
}

const rulesPathOf = (c: PromptContext) => `${c.projectRoot.replaceAll('\\', '/')}/${RULES_FILE}`;

const T = {
  en: {
    intro: (c: PromptContext) =>
      `You work as **${c.agent}** (model family **${c.family}**) on the project in \`${c.projectRoot}\`, coordinated by CooperationAI. Another model family reviews your work; you never review your own family's.`,
    first: (c: PromptContext) =>
      `Before anything: read \`${rulesPathOf(c)}\` completely, then tell me in one sentence how many rules are in "Rules that must never be broken" (there are ${NEVER_BREAK.length}).`,
    author: (c: PromptContext) =>
      `Your task: **${c.taskId} — ${c.taskTitle}** (you are the author).\n- Say hello (\`coop_hello\`), then take it: \`coop_take_task ${c.taskId}\` (or \`coop take ${c.taskId} --as ${c.agent}\`).\n- Create the worktree: \`coop worktree ${c.taskId} --branch <type>/<name>\` and work only there.\n- Only the scope; work outside it becomes a new task. Tests, and a sabotage proof for every fix and guard.\n- Run the checks, then \`coop_submit_for_review\` with your log.`,
    reviewer: (c: PromptContext) =>
      `Your task: review **${c.taskId} — ${c.taskTitle}**.\n- Say hello (\`coop_hello\`), then \`coop_take_review ${c.taskId}\` (refused if your family wrote it).\n- Work in its worktree${c.worktree ? ` (\`${c.worktree}\`)` : ''}; change no code. Check scope, definition of done and rules; run the checks; repeat one sabotage and restore it.\n- \`coop_add_review\`: each finding [important]/[nit]/[question] with file:line and a failure scenario; round 1 → repair if anything is important, else done.`,
    repair: (c: PromptContext) =>
      `Your task: repair **${c.taskId} — ${c.taskTitle}** after its review (you are the author).\n- Read the review round at the end of the task file. Fix in the worktree${c.worktree ? ` (\`${c.worktree}\`)` : ''}; prove each fix by sabotage.\n- \`coop_repair_done\` with one answer per finding: "→ fixed in <sha> (test, sabotage)" or "→ declined: <reason>". There is one repair round only.`,
    end: 'Finish after this one task: tell me what you did, the status you set, and what you did not check. Then wait for me.',
  },
  pl: {
    intro: (c: PromptContext) =>
      `Pracujesz jako **${c.agent}** (rodzina modeli **${c.family}**) przy projekcie w \`${c.projectRoot}\`, koordynowanym przez CooperationAI. Twoją pracę sprawdza inna rodzina modeli; nigdy nie przeglądasz pracy własnej rodziny.`,
    first: (c: PromptContext) =>
      `Zanim cokolwiek zrobisz: przeczytaj w całości \`${rulesPathOf(c)}\` i potwierdź mi w jednym zdaniu, ile zasad jest w „Rules that must never be broken” (jest ich ${NEVER_BREAK.length}).`,
    author: (c: PromptContext) =>
      `Twoje zadanie: **${c.taskId} — ${c.taskTitle}** (jesteś autorem).\n- Przedstaw się (\`coop_hello\`), potem weź zadanie: \`coop_take_task ${c.taskId}\` (albo \`coop take ${c.taskId} --as ${c.agent}\`).\n- Utwórz worktree: \`coop worktree ${c.taskId} --branch <typ>/<nazwa>\` i pracuj tylko tam.\n- Tylko zakres zadania; praca spoza niego to nowe zadanie. Testy i dowód sabotażu dla każdej poprawki i zabezpieczenia.\n- Uruchom sprawdzenia, potem \`coop_submit_for_review\` z logiem.`,
    reviewer: (c: PromptContext) =>
      `Twoje zadanie: przegląd **${c.taskId} — ${c.taskTitle}**.\n- Przedstaw się (\`coop_hello\`), potem \`coop_take_review ${c.taskId}\` (odmowa, jeśli napisała je Twoja rodzina).\n- Pracuj w jego worktree${c.worktree ? ` (\`${c.worktree}\`)` : ''}; nie zmieniaj kodu. Sprawdź zakres, definicję ukończenia i zasady; uruchom sprawdzenia; powtórz jeden sabotaż i przywróć stan.\n- \`coop_add_review\`: każda uwaga [important]/[nit]/[question] z plik:linia i scenariuszem błędu; runda 1 → repair, jeśli coś jest ważne, inaczej done.`,
    repair: (c: PromptContext) =>
      `Twoje zadanie: poprawki w **${c.taskId} — ${c.taskTitle}** po przeglądzie (jesteś autorem).\n- Przeczytaj rundę przeglądu na końcu pliku zadania. Poprawiaj w worktree${c.worktree ? ` (\`${c.worktree}\`)` : ''}; każdą poprawkę potwierdź sabotażem.\n- \`coop_repair_done\` z odpowiedzią na każdą uwagę: „→ fixed in <sha> (test, sabotaż)” albo „→ declined: <powód>”. Jest tylko jedna runda poprawek.`,
    end: 'Kończysz po tym jednym zadaniu: powiedz, co zrobiłeś, jaki status ustawiłeś i czego nie sprawdziłeś. Potem czekaj na mnie.',
  },
} as const;

/** The prompt the owner pastes into an agent's chat for one role on one task (Dispatch, §5.5). */
export function rolePrompt(role: Role, language: PromptLanguage, ctx: PromptContext): string {
  const t = T[language];
  const mode = workModeNote(ctx.workMode ?? 'safe', role, language);
  return (
    [t.intro(ctx), t.first(ctx), t[role](ctx), ...(mode ? [mode] : []), t.end].join('\n\n') + '\n'
  );
}
