// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { describe, expect, it } from 'vitest';
import { routeFor } from './routeContext';

/**
 * Review finding C1 (Domain navigation, Phase 1), and the learner's rule from it (2026-12-12): a
 * link to a page that opens without asking must keep the open preparation.
 *
 * - A `domain` page also works for the Domain, so without `?prep` it opens as the Domain's and the
 *   work done there is recorded under the Domain.
 * - A `global` page's writes don't depend on the open preparation (a sitting writes to its own), but
 *   it shows the sidebar, or leads to a page that does, and the next page follows the address:
 *   without `?prep` that is the Domain's too.
 * - A `preparation` or `unowned` page asks "Which preparation?", so a link there records nothing
 *   wrongly. Those are not checked here, and are left for Phase 2.
 *
 * This reads a link whose target is written on the same line. It can't see a target held in a
 * variable, in data or in a ternary, a query rewrite, or a `prepLink` with no preparation open:
 * `e2e/domain-prep-links.spec.ts` and `e2e/domain-prep-flows.spec.ts` follow the rendered links and
 * check whose record the work becomes.
 */
const sources = import.meta.glob<string>(['../**/*.tsx', '!../**/*.test.tsx'], { query: '?raw', import: 'default', eager: true });

const EXEMPT: Record<string, string> = {
  '../App.tsx': 'the routes themselves',
  '../components/home/DomainHome.tsx': "the Domain's own Home: no preparation is open, and its work is the Domain's",
  '../pages/DomainSayItPage.tsx': "the Domain's own answers, and the Domain's own scenarios",
  '../pages/SubjectPage.tsx': 'the preparation overview page: left for Phase 2 by the learner',
};

/** Links that still drop the preparation, left for Phase 2 by the learner (2026-12-12). A
 *  notification's "Edit plan" is the other one: its address comes from the server. */
const KNOWN_GAPS = [
  '../pages/WorkspacePage.tsx: "/evidence"',
  '../pages/EvidencePage.tsx: "/workspace"',
];
/** Plain on purpose: the open preparation is not the one to name any more. */
const PLAIN = [
  "../pages/PreparationNewPage.tsx: '/preparations'", // after creating one, which becomes the header
  '../pages/DomainsPage.tsx: guidePreviewPath(cp.pack_id', // a preview of the Domain's own pin
];
/** Every link to the preparation overview page is part of the first gap. */
const OVERVIEW = /^\/subjects\//;

const LINK = /(?:\b(?:to|href)=(?:\{|(?="))|\bnavigate\()([^\n]*)/g;
const BUILT = /^\s*(?:(?:withPreview|guideChapterPath|guidePreviewPath|scenarioPath)\(|[`$\w{?!.]*\.basePath\b)/;

/** The address a link's target spells out, its `${…}` parts as ids; null when it isn't spelled out. */
function addressOf(target: string): string | null {
  const written = /^\s*(["'`])(\/.*?)\1/.exec(target)?.[2];
  return written === undefined ? null : written.replace(/\$\{[^}]*\}/g, '1').replace(/[?#].*$/, '');
}

function needsPrep(target: string): boolean {
  if (BUILT.test(target)) return true;
  const address = addressOf(target);
  // "/" is Domain Home, on purpose: what "Home" opens inside a Domain.
  if (address === null || address === '/' || OVERVIEW.test(address)) return false;
  const need = routeFor(address)?.need;
  return need === 'domain' || need === 'global' || need === 'owned';
}

function unkept(source: string): string[] {
  return [...source.matchAll(LINK)].map((m) => m[1]).filter(needsPrep).map((t) => t.trim().slice(0, 90));
}

describe("links to pages that open without asking keep the open preparation", () => {
  it('every one written as an address goes through prepLink', () => {
    const dropped = Object.entries(sources)
      .filter(([file]) => !(file in EXEMPT))
      .flatMap(([file, source]) => unkept(source).map((target) => `${file}: ${target}`))
      .filter((link) => ![...KNOWN_GAPS, ...PLAIN].some((known) => link.startsWith(known)));
    expect(dropped).toEqual([]);
  });

  it('lists no exemption that no longer applies', () => {
    for (const file of Object.keys(EXEMPT)) expect(sources[file], file).toBeDefined();
    for (const gap of [...KNOWN_GAPS, ...PLAIN]) {
      const [file, target] = gap.split(': ');
      expect(unkept(sources[file]).some((t) => t.startsWith(target)), gap).toBe(true);
    }
  });

  it('sees each way a link is written, and only the pages that open without asking', () => {
    for (const link of [
      '<Button to="/learn">', '<Button to={`/roadmaps/${id}`}>', 'onClick={() => navigate(`/roadmaps/${id}/topics/${t}`)}',
      '<Link to={lab.basePath}>', '<Link to={`${lab.basePath}/${e.slug}`}>', '<Link to={guideChapterPath(p, c)}>',
      '<Button to="/settings/ai">', '<Box component="a" href="/settings/ai">', "navigate('/system-design')", '<Link to={`/exam-review/${id}`}>', '<Link to="/recordings">',
    ]) expect(unkept(link), link).toHaveLength(1);
    for (const link of ["<Link to={prepLink('/learn')}>", '<Link to="/">', '<Link to="/practice">', '<Link to="/question-bank?x=1">', '<Link to={`/subjects/${id}`}>']) {
      expect(unkept(link), link).toHaveLength(0);
    }
  });
});
