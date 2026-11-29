import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FrontMatter, FrontMatterError, formatValue, parseValue } from './front-matter.js';
import { parseTaskFile } from './parse.js';

const fixtures = join(import.meta.dirname, '../../test-fixtures/le');
const leFiles = readdirSync(fixtures).filter((f) => f.endsWith('.md'));

const sample = [
  '---',
  'id: CA-07',
  'title: Progress view: live',
  'status: todo              # todo | in_progress | review',
  'custom_key: keep me   # owner note',
  '# a comment line',
  '',
  'depends_on: [CA-05, CA-06]',
  'author:',
  '---',
  '',
  '# CA-07 — Progress view',
  '---',
  'body text with a --- line above',
  '',
].join('\n');

describe('front matter round trip', () => {
  it('has the 40 JustMakeAwsomeCv task files as fixtures', () => {
    expect(leFiles).toHaveLength(40);
  });

  it.each(leFiles)('%s serialises to identical bytes', (name) => {
    const text = readFileSync(join(fixtures, name), 'utf8');
    expect(FrontMatter.parse(text).toString()).toBe(text);
  });

  it.each(leFiles)('%s is a valid task', (name) => {
    const parsed = parseTaskFile(readFileSync(join(fixtures, name), 'utf8'), name);
    expect(parsed.ok ? [] : parsed.problems).toEqual([]);
  });

  it('keeps CRLF line endings and a BOM', () => {
    const text = '﻿' + sample.replaceAll('\n', '\r\n');
    const doc = FrontMatter.parse(text);
    expect(doc.toString()).toBe(text);
    doc.set('status', 'review');
    expect(doc.toString()).toBe(text.replace('status: todo    ', 'status: review  '));
  });

  it('keeps the body byte for byte, including "---" lines in it', () => {
    expect(FrontMatter.parse(sample).body).toBe(
      '\n# CA-07 — Progress view\n---\nbody text with a --- line above\n',
    );
  });
});

describe('reading values', () => {
  const doc = FrontMatter.parse(sample);

  it('splits on the first colon only', () => {
    expect(doc.get('title')).toBe('Progress view: live');
  });

  it('reads lists, empty values and strips comments', () => {
    expect(doc.get('depends_on')).toEqual(['CA-05', 'CA-06']);
    expect(doc.get('author')).toBeNull();
    expect(doc.get('status')).toBe('todo');
    expect(doc.get('custom_key')).toBe('keep me');
    expect(doc.get('missing')).toBeUndefined();
  });

  it('starts a comment at " #" only, as YAML does', () => {
    expect(FrontMatter.parse('---\ntitle: Fix#12 now\n---\n').get('title')).toBe('Fix#12 now');
    expect(FrontMatter.parse('---\ntitle: Fix #12 now\n---\n').get('title')).toBe('Fix');
  });

  it('does not see a comment inside quotes', () => {
    const text = '---\ntitle: "a # b"  # real\nfiles: ["x #1", y] # c\n---\n';
    const doc = FrontMatter.parse(text);
    expect(doc.get('title')).toBe('a # b');
    expect(doc.get('files')).toEqual(['x #1', 'y']);
    doc.set('title', 'c # d');
    expect(doc.toString()).toBe(text.replace('"a # b"', '"c # d"'));
  });

  it('reads a title that starts with a quote but is not a quoted string', () => {
    const text = '---\ntitle: "Open web app" and the pairing code\n---\n';
    expect(FrontMatter.parse(text).get('title')).toBe('"Open web app" and the pairing code');
  });

  it('unquotes quoted values', () => {
    expect(parseValue('"a # b"')).toBe('a # b');
    expect(parseValue("'it''s'")).toBe("it's");
    expect(parseValue('["a, b", c]')).toEqual(['a, b', 'c']);
    expect(parseValue('[\'x, y\', "z\\", w"]')).toEqual(['x, y', 'z", w']);
  });
});

describe('writing values', () => {
  it('changes only the line that is set and keeps its comment column', () => {
    const doc = FrontMatter.parse(sample);
    doc.set('status', 'in_progress');
    doc.set('author', 'claude-code');
    expect(doc.toString()).toBe(
      sample
        .replace('status: todo              #', 'status: in_progress       #')
        .replace('author:\n', 'author: claude-code\n'),
    );
  });

  it('keeps one space before the comment when the value is longer than the old column', () => {
    const doc = FrontMatter.parse('---\nstatus: todo  # note\n---\n');
    doc.set('status', 'in_progress');
    expect(doc.toString()).toBe('---\nstatus: in_progress # note\n---\n');
  });

  it('leaves the bytes alone when the value does not change', () => {
    const text = '---\nmerged: "abc"\ndepends_on: [ A-1 ,A-2 ]\n---\n';
    const doc = FrontMatter.parse(text);
    doc.set('merged', 'abc');
    doc.set('depends_on', ['A-1', 'A-2']);
    expect(doc.toString()).toBe(text);
  });

  it('adds a new key before the closing line', () => {
    const doc = FrontMatter.parse('---\nid: CA-01\n---\nbody\n');
    doc.set('author_family', 'claude');
    expect(doc.toString()).toBe('---\nid: CA-01\nauthor_family: claude\n---\nbody\n');
  });

  it('clears a value to an empty "key:" line', () => {
    const doc = FrontMatter.parse('---\nauthor: gemini\n---\n');
    doc.set('author', null);
    expect(doc.toString()).toBe('---\nauthor:\n---\n');
  });

  it('quotes what would otherwise read back differently', () => {
    for (const value of ['a # b', '[x]', '', ' padded', 'null', '"q"']) {
      const doc = FrontMatter.parse('---\nx: 1\n---\n');
      doc.set('x', value);
      expect(FrontMatter.parse(doc.toString()).get('x')).toBe(value);
    }
    expect(formatValue(['a, b', 'c'])).toBe('["a, b", c]');
    for (const list of [['a, b', 'c'], ['x]', '#y', 'it"s'], []]) {
      const doc = FrontMatter.parse('---\nx: 1\n---\n');
      doc.set('x', list);
      expect(FrontMatter.parse(doc.toString()).get('x')).toEqual(list);
    }
    expect(formatValue(3)).toBe('3');
  });
});

describe('broken front matter', () => {
  const lineOf = (text: string) => {
    try {
      FrontMatter.parse(text);
    } catch (error) {
      if (error instanceof FrontMatterError) return [error.line, error.message];
    }
    return null;
  };

  it('reports the missing opening line', () => {
    expect(lineOf('id: CA-01\n')).toEqual([1, 'The file must start with a "---" line.']);
  });

  it('reports the missing closing line', () => {
    expect(lineOf('---\nid: CA-01\nstatus: todo\n')?.[0]).toBe(3);
  });

  it('reports a line that is not key: value', () => {
    expect(lineOf('---\nid: CA-01\n  - nested\n---\n')?.[0]).toBe(3);
  });

  it('reports a duplicate key on its second line', () => {
    expect(lineOf('---\nid: CA-01\nid: CA-02\n---\n')).toEqual([
      3,
      '"id" appears twice (first on line 2).',
    ]);
  });
});

describe("'' escapes in single quotes", () => {
  it('do not end the value or start a comment', () => {
    const doc = FrontMatter.parse("---\ntitle: 'it''s # not a comment'  # real\n---\n");
    expect(doc.get('title')).toBe("it's # not a comment");
  });

  it('do not split a list item', () => {
    const doc = FrontMatter.parse("---\nfiles: ['it''s, a', b]\n---\n");
    expect(doc.get('files')).toEqual(["it's, a", 'b']);
  });
});
