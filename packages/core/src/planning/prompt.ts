import { NEVER_BREAK, RULES_FILE } from '../templates/rules.js';
import type { PromptLanguage } from '../templates/prompts.js';

/** A whole first plan of a project, or one feature added to an existing plan. */
export type PlanKind = 'project' | 'feature';

export interface PlanPromptContext {
  agent: string;
  family: string;
  /** Absolute path of the main checkout. */
  projectRoot: string;
  /** The owner's goal in their own words (project start or the feature). */
  goal: string;
}

const rulesPath = (c: PlanPromptContext) => `${c.projectRoot.replaceAll('\\', '/')}/${RULES_FILE}`;
/** The owner's words as a quoted block, so they read as the goal, not as more instructions. */
const quoted = (goal: string) =>
  goal
    .trim()
    .split(/\r?\n/)
    .map((l) => `> ${l}`.trimEnd())
    .join('\n');

const T = {
  en: {
    intro: (c: PlanPromptContext) =>
      `You work as **${c.agent}** (model family **${c.family}**) on the project in \`${c.projectRoot}\`, coordinated by CooperationAI.`,
    first: (c: PlanPromptContext) =>
      `Before anything: read \`${rulesPath(c)}\` completely, then tell me in one sentence how many rules are in "Rules that must never be broken" (there are ${NEVER_BREAK.length}).`,
    project: (c: PlanPromptContext) =>
      `Your job: **draft the first plan of this project** — you write no code now.\n\nMy goal:\n\n${quoted(c.goal)}\n\n- Say hello (\`coop_hello\`). Use the \`coop-plan\` skill.\n- Read the README, the plan file and the code layout first.\n- Split the work into epics and small tasks: 0.5–1.5 days each (above 2 days is refused — split it), 3–7 sub-points, the files each one changes, dependencies only where needed, a definition of done; prefer tasks that two agents can do at the same time.\n- What only I can decide: owner questions, and the tasks that need the answer wait for them.\n- Send the whole plan in **one** \`coop_plan\` call. If it is refused, fix what the message says and send it again.\n- The tasks of a first plan are proposals: tell me to look at them on the Dispatch page, where I accept, edit or reject them.`,
    feature: (c: PlanPromptContext) =>
      `Your job: **plan one new feature** in the existing plan — you write no code now.\n\nThe feature:\n\n${quoted(c.goal)}\n\n- Say hello (\`coop_hello\`) and look at the board (\`coop_board\`). Use the \`coop-plan\` skill.\n- Add **one epic** with its subtasks (0.5–1.5 days each, 3–7 sub-points, files, definition of done). Subtasks may depend on existing tasks by id; do not change existing tasks.\n- Owner questions for what only I can decide.\n- Send it in **one** \`coop_plan\` call; if it is refused, fix what the message says and send it again.\n- Tell me the new ids; proposals wait for me on the Dispatch page.`,
    end: 'Stop after the plan is created: list the epics and tasks with their estimates and the questions for me. Then wait for me.',
  },
  pl: {
    intro: (c: PlanPromptContext) =>
      `Pracujesz jako **${c.agent}** (rodzina modeli **${c.family}**) przy projekcie w \`${c.projectRoot}\`, koordynowanym przez CooperationAI.`,
    first: (c: PlanPromptContext) =>
      `Zanim cokolwiek zrobisz: przeczytaj w całości \`${rulesPath(c)}\` i potwierdź mi w jednym zdaniu, ile zasad jest w „Rules that must never be broken” (jest ich ${NEVER_BREAK.length}).`,
    project: (c: PlanPromptContext) =>
      `Twoje zadanie: **przygotuj pierwszy plan tego projektu** — teraz nie piszesz kodu.\n\nMój cel:\n\n${quoted(c.goal)}\n\n- Przedstaw się (\`coop_hello\`). Użyj skilla \`coop-plan\`.\n- Najpierw przeczytaj README, plik planu i układ kodu.\n- Podziel pracę na epiki i małe zadania: 0,5–1,5 dnia każde (powyżej 2 dni jest odrzucane — podziel je), 3–7 podpunktów, pliki, które zmienia, zależności tylko tam, gdzie trzeba, definicja ukończenia; wybieraj zadania, które dwaj agenci mogą robić jednocześnie.\n- To, o czym mogę zdecydować tylko ja: pytania do mnie, a zadania, które potrzebują odpowiedzi, na nie czekają.\n- Wyślij cały plan **jednym** wywołaniem \`coop_plan\`. Jeśli zostanie odrzucony, popraw to, co mówi komunikat, i wyślij ponownie.\n- Zadania pierwszego planu to propozycje: powiedz mi, żebym je przejrzał na stronie Dispatch, gdzie je akceptuję, poprawiam albo odrzucam.`,
    feature: (c: PlanPromptContext) =>
      `Twoje zadanie: **zaplanuj jedną nową funkcję** w istniejącym planie — teraz nie piszesz kodu.\n\nFunkcja:\n\n${quoted(c.goal)}\n\n- Przedstaw się (\`coop_hello\`) i zajrzyj na tablicę (\`coop_board\`). Użyj skilla \`coop-plan\`.\n- Dodaj **jeden epik** z podzadaniami (0,5–1,5 dnia każde, 3–7 podpunktów, pliki, definicja ukończenia). Podzadania mogą zależeć od istniejących zadań po id; nie zmieniaj istniejących zadań.\n- Pytania do mnie o to, o czym decyduję tylko ja.\n- Wyślij to **jednym** wywołaniem \`coop_plan\`; jeśli zostanie odrzucone, popraw to, co mówi komunikat, i wyślij ponownie.\n- Podaj mi nowe id; propozycje czekają na mnie na stronie Dispatch.`,
    end: 'Kończysz, gdy plan jest utworzony: wypisz epiki i zadania z szacunkami oraz pytania do mnie. Potem czekaj na mnie.',
  },
} as const;

/** The prompt the owner pastes into an agent's chat to draft a plan (main plan §4.5). */
export function planPrompt(
  kind: PlanKind,
  language: PromptLanguage,
  ctx: PlanPromptContext,
): string {
  const t = T[language];
  return [t.intro(ctx), t.first(ctx), t[kind](ctx), t.end].join('\n\n') + '\n';
}
