// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { describe, expect, it } from 'vitest';

/**
 * Navigation design, Phase 2 (Task 5, D4): `prep` names a preparation in an address; `subject` is
 * its old name, still read (and rewritten) by the provider for old bookmarks and copied links, but
 * written by nothing in the app. A link built with `?subject=` would work only through that rewrite
 * and would keep the old name alive. Only the files that read or strip it may mention it.
 */
const sources = import.meta.glob<string>(['../**/*.ts', '../**/*.tsx', '!../**/*.test.ts', '!../**/*.test.tsx', '!../types/**'], {
  query: '?raw', import: 'default', eager: true,
});
const ALLOWED = ['../context/PreparationContext.tsx', '../context/resolvePreparation.ts', '../services/prepLinks.ts'];
const LITERAL = /(["'`])((?:(?!\1).)*[?&]subject=(?:(?!\1).)*)\1/g;
// A query built in code: `.set('subject', …)`, `.append(…)`, or `new URLSearchParams({ subject: … })`.
const PARAM_WRITE = /\.(?:set|append)\(\s*["'`]subject["'`]|URLSearchParams\(\s*\{[^}]*\bsubject\s*:/g;

function writers(source: string): string[] {
  return source.split('\n')
    .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
    .flatMap((line) => [
      ...[...line.matchAll(LITERAL)].map((m) => m[2].slice(0, 80)),
      ...[...line.matchAll(PARAM_WRITE)].map(() => line.trim().slice(0, 80)),
    ]);
}

describe('no internal link writes ?subject=', () => {
  it('none, outside the files that read or strip it', () => {
    const found = Object.entries(sources)
      .filter(([file]) => !ALLOWED.includes(file))
      .flatMap(([file, source]) => writers(source).map((w) => `${file}: ${w}`));
    expect(found).toEqual([]);
  });

  it('sees one when it is written', () => {
    expect(writers('to={`/exam-setup?kind=mock&subject=${id}`}')).toHaveLength(1);
    expect(writers("navigate('/question-bank?subject=4')")).toHaveLength(1);
    expect(writers("// an old `?subject=` link")).toHaveLength(0);
    expect(writers("params.get('subject')")).toHaveLength(0);
    // Phase 2 minor P2-13: a query built with URLSearchParams writes it too.
    expect(writers("params.set('subject', String(id))")).toHaveLength(1);
    expect(writers('searchParams.append("subject", id)')).toHaveLength(1);
    expect(writers("new URLSearchParams({ subject: String(id) })")).toHaveLength(1);
    expect(writers("params.delete('subject')")).toHaveLength(0);
  });
});
