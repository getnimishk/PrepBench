// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { describe, expect, it } from 'vitest';

/**
 * Review finding C1 (Domain navigation, Phase 1). A roadmap, topic, guide, scenario or lab page
 * also works for a Domain, so a link there that drops `?prep` doesn't ask which preparation: it
 * opens the page as the Domain's, and the work is recorded under the Domain. Every such link in
 * the app therefore goes through `usePrepLink()`, or is listed here with why it doesn't. One known
 * exception is server data this can't see: a notification's "Edit plan" names a preparation of its
 * own, not the open one, and is left for Phase 2.
 *
 * The same for what comes one step before them (finding N2): a sitting, its review page, Search and
 * Evidence have the sidebar, or links of their own, into those pages.
 *
 * This reads a link whose target is written on the same line. It can't see a target held in a
 * variable, in data or in a ternary, a query rewrite, or a `prepLink` with no preparation open.
 * `e2e/domain-prep-links.spec.ts` follows the rendered links on one page of each kind and checks
 * whose record the work becomes; the Lakehouse Lab's query and the editor have unit tests.
 */
const sources = import.meta.glob<string>(['../**/*.tsx', '!../**/*.test.tsx'], { query: '?raw', import: 'default', eager: true });

const EXEMPT: Record<string, string> = {
  '../App.tsx': 'the routes themselves',
  '../components/home/DomainHome.tsx': "the Domain's own Home: no preparation is open, and its work is the Domain's",
  '../pages/DomainSayItPage.tsx': "the Domain's own answers, and the Domain's own scenarios",
  '../pages/DomainsPage.tsx': "a read-only preview of a guide the Domain pins",
};

/** Links to these pages that still drop the preparation, left for Phase 2 by the learner
 *  (2026-12-12). Links to other pages aren't checked here: CLAUDE.md lists what else drops it. */
const KNOWN_GAPS = [
  '../pages/WorkspacePage.tsx: "/evidence"',
];

/** A link's target (`to=…`, `navigate(…)`) that is one of those pages, by address or by the function that builds it. */
const LINK = /(?:\bto=(?:\{|(?="))|\bnavigate\()([^\n]*)/g;
const TARGET = /^\s*(?:["'`]\/(?:roadmaps|learn|scenarios|lab|databricks-sandbox|exam|exam-review|search|evidence)(?:[/"'`?]|$)|(?:withPreview|guideChapterPath|guidePreviewPath|scenarioPath)\(|[`$\w{?!.]*\.basePath\b)/;

function unkept(source: string): string[] {
  return [...source.matchAll(LINK)].map((m) => m[1]).filter((target) => TARGET.test(target)).map((t) => t.trim().slice(0, 90));
}

describe('links into pages that would otherwise be the Domain\'s keep the open preparation', () => {
  it('every one written as an address goes through prepLink', () => {
    const dropped = Object.entries(sources)
      .filter(([file]) => !(file in EXEMPT))
      .flatMap(([file, source]) => unkept(source).map((target) => `${file}: ${target}`))
      .filter((link) => !KNOWN_GAPS.some((gap) => link.startsWith(gap)));
    expect(dropped).toEqual([]);
  });

  it('lists no exemption that no longer applies', () => {
    for (const file of Object.keys(EXEMPT)) expect(sources[file], file).toBeDefined();
    for (const gap of KNOWN_GAPS) {
      const [file, target] = gap.split(': ');
      expect(unkept(sources[file]).some((t) => t.startsWith(target)), gap).toBe(true);
    }
  });

  it('sees each way a link is written', () => {
    expect(unkept('<Button to="/learn">')).toHaveLength(1);
    expect(unkept('<Button to={`/roadmaps/${id}`}>')).toHaveLength(1);
    expect(unkept('onClick={() => navigate(`/roadmaps/${id}/topics/${t}`)}')).toHaveLength(1);
    expect(unkept('<Link to={lab.basePath}>')).toHaveLength(1);
    expect(unkept('<Link to={`${lab.basePath}/${e.slug}`}>')).toHaveLength(1);
    expect(unkept('<Link to={guideChapterPath(p, c)}>')).toHaveLength(1);
    expect(unkept("<Link to={prepLink('/learn')}>")).toHaveLength(0);
    expect(unkept('<Link to="/workspace">')).toHaveLength(0);
  });
});
