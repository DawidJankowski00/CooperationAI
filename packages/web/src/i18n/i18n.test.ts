import { describe, expect, it } from 'vitest';
import { en } from './en.js';
import { format, initialLanguage } from './format.js';
import { pl } from './pl.js';

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('messages', () => {
  it('Polish has exactly the English keys', () => {
    expect(Object.keys(pl).sort()).toEqual(Object.keys(en).sort());
  });

  it.each(Object.keys(en) as (keyof typeof en)[])(
    '%s has the same placeholders in both languages',
    (key) => {
      expect(placeholders(pl[key])).toEqual(placeholders(en[key]));
    },
  );

  it('no text is empty', () => {
    for (const messages of [en, pl]) {
      for (const [key, text] of Object.entries(messages)) expect(text.trim(), key).not.toBe('');
    }
  });
});

describe('format', () => {
  it('fills placeholders and keeps unknown ones visible', () => {
    expect(format('About {name}', { name: 'X' })).toBe('About X');
    expect(format('{a} and {b}', { a: 1 })).toBe('1 and {b}');
  });
});

describe('initialLanguage', () => {
  it('prefers the saved choice, then a Polish browser, then English', () => {
    expect(initialLanguage('en', ['pl-PL'])).toBe('en');
    expect(initialLanguage(null, ['pl-PL', 'en'])).toBe('pl');
    expect(initialLanguage(null, ['de-DE', 'en-US'])).toBe('en');
    expect(initialLanguage('fr', ['en-US'])).toBe('en');
  });
});
