/**
 * Parser for owner questions in `plan.md` (main plan §16).
 *
 * Questions live under a `## … Questions …` section as numbered or bulleted items starting with
 * `Q<n>` (optionally wrapped in bold `**Q1 — …**`). A question is answered when an indented
 * `Answer: …` line with non-empty text follows it.
 */

export interface OwnerQuestion {
  /** Question identifier such as `Q1`. */
  id: string;
  /** Question text (without the leading list marker). */
  text: string;
  /** Answer text when an indented `Answer: …` line follows the question, or `null`. */
  answer: string | null;
  /** Convenience flag equal to `answer !== null`. */
  answered: boolean;
  /** 1-based line number of the question in the document. */
  line: number;
}

const HEADING_RE = /^(#{1,6})\s+(.*)$/;
const QUESTIONS_HEADING_RE = /\bquestions\b/i;
const QUESTION_ITEM_RE = /^(?:\d+[.)]|[-*+])\s+(?:\*\*)?(Q\d+)\b/;
const ANSWER_LINE_RE = /^(?:[ \t]{2,}|\t)Answer:\s*(.*)$/i;

/**
 * Extracts owner questions and their answers from `plan.md` content.
 *
 * If the document contains a heading with "questions" (e.g. `## 16. Open questions (owner)`),
 * only that section (until the next heading of the same or higher level) is scanned; otherwise
 * the whole text is scanned so standalone snippets also work.
 */
export function parseOwnerQuestions(markdown: string): OwnerQuestion[] {
  const rawLines = markdown.split(/\r\n|\n|\r/);
  let startLine = 0;
  let endLine = rawLines.length;
  let sectionLevel = 0;

  for (let i = 0; i < rawLines.length; i++) {
    const match = HEADING_RE.exec(rawLines[i] as string);
    if (!match) continue;
    const level = (match[1] as string).length;
    const title = match[2] as string;
    if (sectionLevel === 0) {
      if (QUESTIONS_HEADING_RE.test(title)) {
        sectionLevel = level;
        startLine = i + 1;
      }
    } else if (level <= sectionLevel) {
      endLine = i;
      break;
    }
  }

  const questions: OwnerQuestion[] = [];
  let current: OwnerQuestion | null = null;

  for (let i = startLine; i < endLine; i++) {
    const line = rawLines[i] as string;
    const itemMatch = QUESTION_ITEM_RE.exec(line);
    if (itemMatch) {
      const id = itemMatch[1] as string;
      const text = line.replace(/^(?:\d+[.)]|[-*+])\s+/, '').trim();
      current = { id, text, answer: null, answered: false, line: i + 1 };
      questions.push(current);
      continue;
    }

    if (current) {
      const answerMatch = ANSWER_LINE_RE.exec(line);
      if (answerMatch) {
        const value = (answerMatch[1] as string).trim();
        if (value !== '') {
          current.answer = current.answer ? `${current.answer}\n${value}` : value;
          current.answered = true;
        }
      }
    }
  }

  return questions;
}

/** Returns the set of question ids that do not have an `Answer:` yet. */
export function openQuestionIds(questions: readonly OwnerQuestion[]): Set<string> {
  return new Set(questions.filter((q) => !q.answered).map((q) => q.id));
}
