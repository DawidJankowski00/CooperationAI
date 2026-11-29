import { FrontMatter, FrontMatterError } from './front-matter.js';
import { taskSchema, type Task } from './schema.js';

/** Why a task file cannot be used. The file itself is never changed or dropped. */
export interface TaskFileProblem {
  file: string;
  /** 1-based line in the file. */
  line: number;
  /** The front matter key the problem is about, when there is one. */
  key?: string;
  reason: string;
}

export type ParsedTaskFile =
  | { ok: true; file: string; task: Task; document: FrontMatter }
  | { ok: false; file: string; problems: TaskFileProblem[] };

/** Parses and validates the text of a task file. `file` is only used in the problems. */
export function parseTaskFile(text: string, file = '<text>'): ParsedTaskFile {
  let document: FrontMatter;
  try {
    document = FrontMatter.parse(text);
  } catch (error) {
    if (error instanceof FrontMatterError) {
      return { ok: false, file, problems: [{ file, line: error.line, reason: error.message }] };
    }
    throw error;
  }
  return validateDocument(document, file);
}

/** Validates an already parsed (and maybe edited) front matter. */
export function validateDocument(document: FrontMatter, file = '<text>'): ParsedTaskFile {
  const result = taskSchema.safeParse(document.toRecord());
  if (result.success) return { ok: true, file, task: result.data, document };
  const problems = result.error.issues.map((issue): TaskFileProblem => {
    const key = typeof issue.path[0] === 'string' ? issue.path[0] : undefined;
    const line = (key && document.lineOf(key)) || 1;
    const missing = key !== undefined && !document.has(key);
    const reason = missing ? `"${key}" is missing.` : `"${key ?? '?'}" ${issue.message}.`;
    return key === undefined ? { file, line, reason } : { file, line, key, reason };
  });
  return { ok: false, file, problems };
}
