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
const FENCE_RE = /^ {0,3}(`{3,}|~{3,})/;
const QUESTIONS_HEADING_RE = /\bquestions\b/i;
const QUESTION_ITEM_RE = /^(?:\d+[.)]|[-*+])\s+(?:\*\*)?(Q\d+)\b/;
const ANSWER_LINE_RE = /^(?:[ \t]{2,}|\t)Answer:\s*(.*)$/i;

function updateFence(line: string, fence: { char: string; len: number } | null) {
  const m = FENCE_RE.exec(line);
  if (!m) return { fence, isFenceLine: false };
  const marker = m[1] as string;
  if (!fence)
    return { fence: { char: marker[0] as string, len: marker.length }, isFenceLine: true };
  if (marker[0] === fence.char && marker.length >= fence.len && line.trim() === marker) {
    return { fence: null, isFenceLine: true };
  }
  return { fence, isFenceLine: false };
}

/**
 * Extracts owner questions and their answers from `plan.md` content.
 *
 * Skips fenced code blocks. If the document contains one or more headings with "questions"
 * (e.g. `## 16. Open questions (owner)`), the last matching section (until the next heading of
 * the same or higher level) is scanned; otherwise the whole text is scanned so standalone
 * snippets also work.
 */
export function parseOwnerQuestions(markdown: string): OwnerQuestion[] {
  const rawLines = markdown.split(/\r\n|\n|\r/);
  let startLine = 0;
  let endLine = rawLines.length;
  let currentSection: { start: number; level: number } | null = null;
  let lastSection: { start: number; end: number } | null = null;
  let fence: { char: string; len: number } | null = null;

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i] as string;
    const fenceState = updateFence(line, fence);
    fence = fenceState.fence;
    if (fenceState.isFenceLine || fence) continue;

    const match = HEADING_RE.exec(line);
    if (!match) continue;
    const level = (match[1] as string).length;
    const title = match[2] as string;
    if (currentSection && level <= currentSection.level) {
      lastSection = { start: currentSection.start, end: i };
      currentSection = null;
    }
    if (QUESTIONS_HEADING_RE.test(title)) {
      currentSection = { start: i + 1, level };
    }
  }
  if (currentSection) {
    lastSection = { start: currentSection.start, end: rawLines.length };
  }
  if (lastSection) {
    startLine = lastSection.start;
    endLine = lastSection.end;
  }

  const questions: OwnerQuestion[] = [];
  let current: OwnerQuestion | null = null;
  fence = null;

  for (let i = startLine; i < endLine; i++) {
    const line = rawLines[i] as string;
    const fenceState = updateFence(line, fence);
    fence = fenceState.fence;
    if (fenceState.isFenceLine || fence) continue;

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
      } else if (line.trim() !== '' && !/^[ \t]/.test(line)) {
        // An unrelated non-indented paragraph ends the current question item.
        current = null;
      }
    }
  }

  return questions;
}

/** Returns the set of question ids that do not have an `Answer:` yet. */
export function openQuestionIds(questions: readonly OwnerQuestion[]): Set<string> {
  return new Set(questions.filter((q) => !q.answered).map((q) => q.id));
}
