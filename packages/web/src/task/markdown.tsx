import type { ReactNode } from 'react';

export interface ParsedTaskBody {
  main: string;
  log: string;
  reviews: { heading: string; content: string }[];
}

/** Splits a task Markdown body into main content, author Log, and Review rounds. */
export function splitTaskBody(raw: string): ParsedTaskBody {
  const lines = raw.split(/\r?\n/);
  const mainLines: string[] = [];
  const logLines: string[] = [];
  const reviews: { heading: string; content: string }[] = [];
  let mode: 'main' | 'log' | 'review' = 'main';
  let currentReview: { heading: string; lines: string[] } | null = null;

  for (const line of lines) {
    if (/^##\s+Review\s+round\b/i.test(line)) {
      if (currentReview) {
        reviews.push({
          heading: currentReview.heading,
          content: currentReview.lines.join('\n').trim(),
        });
      }
      mode = 'review';
      currentReview = { heading: line.replace(/^##\s+/, '').trim(), lines: [] };
      continue;
    }
    if (/^##\s+Log\b/i.test(line)) {
      if (currentReview) {
        reviews.push({
          heading: currentReview.heading,
          content: currentReview.lines.join('\n').trim(),
        });
        currentReview = null;
      }
      mode = 'log';
      continue;
    }
    if (mode === 'main') mainLines.push(line);
    else if (mode === 'log') logLines.push(line);
    else currentReview?.lines.push(line);
  }
  if (currentReview) {
    reviews.push({
      heading: currentReview.heading,
      content: currentReview.lines.join('\n').trim(),
    });
  }
  return {
    main: mainLines.join('\n').trim(),
    log: logLines
      .join('\n')
      .replace(/<!--[\s\S]*?-->/g, '')
      .trim(),
    reviews,
  };
}

/** Safe, dependency-free Markdown renderer (no raw HTML injection). */
export function MarkdownBlocks({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  const nodes: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? '';
    if (!line.trim() || /^\s*<!--[\s\S]*?-->\s*$/.test(line)) {
      i++;
      continue;
    }
    if (/^```/.test(line.trim())) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !/^```/.test((lines[i] ?? '').trim())) {
        code.push(lines[i] ?? '');
        i++;
      }
      i++;
      nodes.push(
        <pre key={`code-${i}`} className="md-code">
          <code>{code.join('\n')}</code>
        </pre>,
      );
      continue;
    }
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      const level = (heading[1] ?? '#').length;
      const title = (heading[2] ?? '').trim();
      if (level === 1) nodes.push(<h2 key={`h-${i}`}>{title}</h2>);
      else if (level === 2) nodes.push(<h3 key={`h-${i}`}>{title}</h3>);
      else nodes.push(<h4 key={`h-${i}`}>{title}</h4>);
      i++;
      continue;
    }
    if (/^>\s?/.test(line)) {
      const quote: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i] ?? '')) {
        quote.push((lines[i] ?? '').replace(/^>\s?/, ''));
        i++;
      }
      nodes.push(
        <blockquote key={`q-${i}`} className="md-quote">
          {quote.join('\n')}
        </blockquote>,
      );
      continue;
    }
    if (/^[-*+]\s+/.test(line)) {
      const items: { checked: boolean | null; text: string }[] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i] ?? '')) {
        const rawItem = (lines[i] ?? '').replace(/^[-*+]\s+/, '');
        const check = /^\[([ xX])\]\s+(.*)$/.exec(rawItem);
        if (check) {
          items.push({ checked: (check[1] ?? ' ').toLowerCase() === 'x', text: check[2] ?? '' });
        } else {
          items.push({ checked: null, text: rawItem });
        }
        i++;
      }
      nodes.push(
        <ul key={`ul-${i}`} className="md-list">
          {items.map((item, idx) => (
            <li key={idx}>
              {item.checked !== null && (
                <input type="checkbox" checked={item.checked} readOnly tabIndex={-1} />
              )}
              <span>{item.text}</span>
            </li>
          ))}
        </ul>,
      );
      continue;
    }
    const para: string[] = [];
    while (
      i < lines.length &&
      (lines[i] ?? '').trim() !== '' &&
      !/^(#{1,3}\s|```|>\s?|[-*+]\s)/.test(lines[i] ?? '')
    ) {
      para.push(lines[i] ?? '');
      i++;
    }
    nodes.push(<p key={`p-${i}`}>{para.join(' ')}</p>);
  }

  return <div className="md-body">{nodes}</div>;
}
