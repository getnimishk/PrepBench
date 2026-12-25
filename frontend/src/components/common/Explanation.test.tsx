// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Explanation } from './Explanation';

describe('Explanation images', () => {
  it('renders a local /assets image on its own line, with its alt text', () => {
    render(<Explanation text="![A diagram](/assets/content/packs/adf/x.png)" />);
    expect(screen.getByRole('img', { name: 'A diagram' })).toHaveAttribute('src', '/assets/content/packs/adf/x.png');
  });

  it('never renders an image from anywhere but /assets', () => {
    render(<Explanation text={'![a](https://example.com/x.png)\n![b](//evil.test/x.png)'} />);
    expect(screen.queryByRole('img')).toBeNull();
  });
});

describe('Explanation links', () => {
  it('renders an https link as an anchor that opens safely in a new tab', () => {
    render(<Explanation text="See [the intro](https://learn.microsoft.com/en-us/azure/data-factory/introduction) first." />);
    const link = screen.getByRole('link', { name: 'the intro' });
    expect(link).toHaveAttribute('href', 'https://learn.microsoft.com/en-us/azure/data-factory/introduction');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('never turns a non-https target into a link', () => {
    render(<Explanation text="[x](javascript:alert(1)) and [y](http://example.com) and [z](data:text/html,hi)" />);
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('renders a fenced block as one code example, without interpreting its contents', () => {
    const fence = '`'.repeat(3);
    const text = ['Before', `${fence}json`, '{ "a": "**not bold**" }', '', '  "b": 1', fence, 'After'].join('\n');
    const { container } = render(<Explanation text={text} />);
    const pre = container.querySelector('pre');
    expect(pre).not.toBeNull();
    expect(pre?.textContent).toBe('{ "a": "**not bold**" }\n\n  "b": 1');
    // A named, focusable group, not a landmark: a chapter holds several examples.
    expect(screen.getByRole('group', { name: 'Code example' })).toBe(pre);
    expect(pre).toHaveAttribute('tabindex', '0');
    expect(container.querySelector('strong')).toBeNull();
    expect(screen.getByText('Before')).toBeInTheDocument();
    expect(screen.getByText('After')).toBeInTheDocument();
  });

  it('keeps bold and code working next to a link', () => {
    render(<Explanation text="**Bold** `code` [docs](https://learn.microsoft.com/) end" />);
    expect(screen.getByText('Bold').tagName).toBe('STRONG');
    expect(screen.getByText('code').tagName).toBe('CODE');
    expect(screen.getByRole('link', { name: 'docs' })).toBeInTheDocument();
  });
});

describe('Explanation in a study guide', () => {
  it('draws ### as an h3, > as a quote and *italic*, with code inside them', () => {
    const text = ['### Why `logs` work', '> **Kafka** is a log', 'A *"call `send()`"* here'].join('\n');
    const { container } = render(<Explanation text={text} guide />);
    expect(screen.getByRole('heading', { level: 3, name: 'Why logs work' })).toBeInTheDocument();
    expect(container.querySelector('blockquote strong')?.textContent).toBe('Kafka');
    expect(container.querySelector('em code')?.textContent).toBe('send()');
  });

  it('draws code inside bold as code, without its backticks', () => {
    const { container } = render(<Explanation text={'- **`-t`** is the ID'} guide />);
    expect(container.querySelector('strong code')?.textContent).toBe('-t');
    expect(container.textContent).not.toContain('`');
  });

  it('leaves the same markers alone outside a guide', () => {
    const { container } = render(<Explanation text={'### Not a heading\n> not a quote\nA *word*'} />);
    expect(screen.queryByRole('heading')).toBeNull();
    expect(container.querySelector('blockquote')).toBeNull();
    expect(container.querySelector('em')).toBeNull();
    expect(screen.getByText('### Not a heading')).toBeInTheDocument();
  });

  it('never reads bold, a lone asterisk or a glob as italic', () => {
    const { container } = render(<Explanation text={'**bold** and 5 * 3 * 2 and system.compute.*'} guide />);
    expect(container.querySelector('em')).toBeNull();
    expect(container.querySelector('strong')?.textContent).toBe('bold');
  });
});
