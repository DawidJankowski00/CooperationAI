/**
 * Line-based model of a task file's front matter.
 *
 * Task files use a flat subset of YAML: `key: value  # comment` lines, flow lists (`[a, b]`),
 * empty values. The model keeps every line exactly as it was (terminators, alignment, comments,
 * unknown keys, blank and comment lines) and rewrites only the lines whose value is set, so an
 * untouched document serialises to identical bytes.
 */

export type RawValue = string | string[] | null;

/** A value that can be written into a front matter line. */
export type WritableValue = string | number | readonly string[] | null;

interface Line {
  text: string;
  eol: string;
}

interface FieldLine {
  key: string;
  value: string;
  comment: string;
  commentColumn: number;
}

export class FrontMatterError extends Error {
  constructor(
    message: string,
    readonly line: number,
  ) {
    super(message);
  }
}

const FIELD = /^([a-z][a-z0-9_]*):(.*)$/;
const BOM = '﻿';

function splitLines(text: string): Line[] {
  const lines: Line[] = [];
  const re = /\r\n|\n|\r/g;
  let start = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    lines.push({ text: text.slice(start, m.index), eol: m[0] });
    start = m.index + m[0].length;
  }
  if (start < text.length) lines.push({ text: text.slice(start), eol: '' });
  return lines;
}

/**
 * Whether the character at `i` inside a quoted value starts an escape that also covers the next
 * character: `\x` in "double" quotes, `''` (one quote) in 'single' quotes.
 */
function isEscape(text: string, i: number, quote: string): boolean {
  if (quote === '"') return text[i] === '\\';
  return text[i] === "'" && text[i + 1] === "'";
}

/** Splits `rest` (everything after `key:`) into value and comment; a comment needs a space before `#`. */
function splitComment(rest: string): { value: string; comment: string; commentColumn: number } {
  // A quote opens a quoted value or list item only where one starts (after spaces, "[" or ",").
  let quote = '';
  let tokenStart = true;
  for (let i = 0; i < rest.length; i++) {
    const c = rest[i] as string;
    if (quote) {
      if (isEscape(rest, i, quote)) i++;
      else if (c === quote) quote = '';
      continue;
    }
    if (c === '#' && i > 0 && /\s/.test(rest[i - 1] as string)) {
      return { value: rest.slice(0, i).trim(), comment: rest.slice(i), commentColumn: i };
    }
    if ((c === '"' || c === "'") && tokenStart) quote = c;
    if (!/\s/.test(c)) tokenStart = c === '[' || c === ',';
  }
  return { value: rest.trim(), comment: '', commentColumn: -1 };
}

function parseField(text: string): FieldLine | null {
  const m = FIELD.exec(text);
  if (!m) return null;
  const key = m[1] as string;
  const { value, comment, commentColumn } = splitComment(m[2] as string);
  return {
    key,
    value,
    comment,
    commentColumn: commentColumn < 0 ? -1 : key.length + 1 + commentColumn,
  };
}

function unquote(value: string): string | null {
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    try {
      const parsed: unknown = JSON.parse(value);
      return typeof parsed === 'string' ? parsed : null;
    } catch {
      return null;
    }
  }
  if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) {
    const inner = value.slice(1, -1);
    return /(^|[^'])'([^']|$)/.test(inner) ? null : inner.replaceAll("''", "'");
  }
  return null;
}

/** Splits list items on commas outside "double" or 'single' quotes. */
function splitList(inner: string): string[] {
  const items: string[] = [];
  let quote = '';
  let start = 0;
  for (let i = 0; i < inner.length; i++) {
    const c = inner[i];
    if (quote) {
      if (isEscape(inner, i, quote)) i++;
      else if (c === quote) quote = '';
    } else if ((c === '"' || c === "'") && inner.slice(start, i).trim() === '') {
      quote = c;
    } else if (c === ',') {
      items.push(inner.slice(start, i));
      start = i + 1;
    }
  }
  items.push(inner.slice(start));
  return items;
}

/** Turns the text of a value into a string, a list or null (empty). */
export function parseValue(value: string): RawValue {
  if (value === '' || value === '~' || value === 'null') return null;
  if (value.startsWith('[') && value.endsWith(']')) {
    const inner = value.slice(1, -1).trim();
    if (inner === '') return [];
    return splitList(inner)
      .map((item) => item.trim())
      .filter((item) => item !== '')
      .map((item) => unquote(item) ?? item);
  }
  return unquote(value) ?? value;
}

function needsQuotes(value: string): boolean {
  return (
    value === '' ||
    value !== value.trim() ||
    /\s#/.test(value) ||
    /^[[\]{}"'#&*!|>%@`~]/.test(value) ||
    value === 'null' ||
    /[\r\n]/.test(value)
  );
}

function formatItem(item: string): string {
  return needsQuotes(item) || /[,\]]/.test(item) ? JSON.stringify(item) : item;
}

/** Formats a value the way task files write it. */
export function formatValue(value: WritableValue): string {
  if (value === null) return '';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'string') return needsQuotes(value) ? JSON.stringify(value) : value;
  return `[${value.map(formatItem).join(', ')}]`;
}

export class FrontMatter {
  private constructor(
    private readonly bom: string,
    private readonly lines: Line[],
    /** Everything after the closing `---` line, byte for byte. */
    readonly body: string,
  ) {}

  /**
   * Parses the front matter at the start of `text`.
   * @throws FrontMatterError with the 1-based line of the problem.
   */
  static parse(text: string): FrontMatter {
    const bom = text.startsWith(BOM) ? BOM : '';
    const all = splitLines(text.slice(bom.length));
    if (all[0]?.text !== '---')
      throw new FrontMatterError('The file must start with a "---" line.', 1);
    const close = all.findIndex((line, i) => i > 0 && line.text === '---');
    if (close < 0)
      throw new FrontMatterError('The front matter has no closing "---" line.', all.length);
    const head = all.slice(0, close + 1);
    const seen = new Map<string, number>();
    for (let i = 1; i < close; i++) {
      const text = (head[i] as Line).text;
      if (text.trim() === '' || text.trimStart().startsWith('#')) continue;
      const field = parseField(text);
      if (!field) throw new FrontMatterError(`Not a "key: value" line: ${text}`, i + 1);
      const first = seen.get(field.key);
      if (first !== undefined) {
        throw new FrontMatterError(`"${field.key}" appears twice (first on line ${first}).`, i + 1);
      }
      seen.set(field.key, i + 1);
    }
    const consumed = head.reduce((n, line) => n + line.text.length + line.eol.length, 0);
    return new FrontMatter(bom, head, text.slice(bom.length + consumed));
  }

  private indexOf(key: string): number {
    for (let i = 1; i < this.lines.length - 1; i++) {
      if (parseField((this.lines[i] as Line).text)?.key === key) return i;
    }
    return -1;
  }

  /** Keys in file order. */
  keys(): string[] {
    const keys: string[] = [];
    for (let i = 1; i < this.lines.length - 1; i++) {
      const field = parseField((this.lines[i] as Line).text);
      if (field) keys.push(field.key);
    }
    return keys;
  }

  has(key: string): boolean {
    return this.indexOf(key) >= 0;
  }

  /** 1-based line number of a key in the file, or undefined. */
  lineOf(key: string): number | undefined {
    const i = this.indexOf(key);
    return i < 0 ? undefined : i + 1;
  }

  get(key: string): RawValue | undefined {
    const i = this.indexOf(key);
    if (i < 0) return undefined;
    return parseValue((parseField((this.lines[i] as Line).text) as FieldLine).value);
  }

  /** All fields as raw values. */
  toRecord(): Record<string, RawValue> {
    const record: Record<string, RawValue> = {};
    for (const key of this.keys()) record[key] = this.get(key) ?? null;
    return record;
  }

  /**
   * Sets a field, keeping its comment (and the comment's column when there is room). A new key is
   * added just before the closing `---`.
   */
  set(key: string, value: WritableValue): void {
    if (!FIELD.test(`${key}:`)) throw new Error(`Invalid key: ${key}`);
    const formatted = formatValue(value);
    const i = this.indexOf(key);
    if (i < 0) {
      const eol = (this.lines[0] as Line).eol || '\n';
      this.lines.splice(this.lines.length - 1, 0, {
        text: `${key}:${formatted ? ' ' : ''}${formatted}`,
        eol,
      });
      return;
    }
    const line = this.lines[i] as Line;
    const field = parseField(line.text) as FieldLine;
    // Same value (also when written differently, e.g. quoted): leave the line's bytes alone.
    if (formatValue(parseValue(field.value)) === formatted) return;
    let text = `${key}:${formatted ? ' ' : ''}${formatted}`;
    if (field.comment) {
      const pad = Math.max(1, field.commentColumn - text.length);
      text += ' '.repeat(pad) + field.comment;
    }
    line.text = text;
  }

  toString(): string {
    return this.bom + this.lines.map((line) => line.text + line.eol).join('') + this.body;
  }
}
