import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ProjectAbout } from '../api/contract.js';
import { I18nProvider } from '../i18n/i18n.js';
import { About, safeHttpUrl } from './AboutPage.js';

const baseProject = (url: string): ProjectAbout => ({
  id: 'demo',
  name: 'Demo',
  path: 'C:\\dev\\demo',
  description: null,
  repository: { url, defaultBranch: 'main' },
  stack: [],
  agents: [],
  workMode: 'safe',
});

const renderAbout = (url: string) =>
  renderToStaticMarkup(
    createElement(I18nProvider, null, createElement(About, { project: baseProject(url) })),
  );

describe('safeHttpUrl', () => {
  it('accepts https and http URLs', () => {
    expect(safeHttpUrl('https://github.com/example/CooperationAI')).toBe(
      'https://github.com/example/CooperationAI',
    );
    expect(safeHttpUrl('http://localhost:3000/repo')).toBe('http://localhost:3000/repo');
  });

  it('rejects javascript:, git@, ssh:, data: and file: URLs', () => {
    for (const bad of [
      'javascript:alert(1)',
      '  JAVASCRIPT:alert(1)',
      'git@github.com:example/CooperationAI.git',
      'ssh://git@github.com/example/CooperationAI.git',
      'data:text/html,<script>alert(1)</script>',
      'file:///etc/passwd',
      '',
    ]) {
      expect(safeHttpUrl(bad)).toBeNull();
    }
  });
});

describe('About repository link', () => {
  it('renders an anchor for https:// and http:// URLs', () => {
    const html = renderAbout('https://github.com/example/CooperationAI');
    expect(html).toContain('<a href="https://github.com/example/CooperationAI"');
  });

  it('renders a javascript: URL as plain text, never as a link', () => {
    const html = renderAbout('javascript:alert(1)');
    expect(html).not.toContain('<a ');
    expect(html).not.toContain('href="javascript:');
    expect(html).toContain('<code>javascript:alert(1)</code>');
  });

  it('renders a git@ SSH remote as plain text, never as a link', () => {
    const html = renderAbout('git@github.com:example/CooperationAI.git');
    expect(html).not.toContain('<a ');
    expect(html).toContain('<code>git@github.com:example/CooperationAI.git</code>');
  });
});
