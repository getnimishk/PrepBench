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
 * - A `preparation` or `unowned` page asks "Which preparation?" without it: an extra question,
 *   nothing recorded wrongly. Phase 2 (Task 5) holds those links to the helper too.
 *
 * This reads a link's whole target (a `to={…}`, `href`, `navigate(…)` or the overview's `open(…)`,
 * over as many lines as it takes), every arm of a ternary in it, and a `const` it names in the same
 * file or in a component helper it is taken from, with every `prepLink(…)` call taken out first (checkpoint 2, Important 1). It can't see a
 * target held in data or built in a `.ts` helper, a query rewrite, or a `prepLink` with no
 * preparation open: `e2e/domain-prep-links.spec.ts` and `e2e/domain-prep-flows.spec.ts` follow the
 * rendered links and check whose record the work becomes.
 */
const sources = import.meta.glob<string>(['../**/*.tsx', '!../**/*.test.tsx'], { query: '?raw', import: 'default', eager: true });
/** Helpers beside the components: a page can take an address from one's result (`const { labPath } = lab`). */
const helpers = Object.values(import.meta.glob<string>(['../components/**/*.ts', '!../**/*.test.ts'], { query: '?raw', import: 'default', eager: true }));

// Each with the exact links it may write plainly (Phase 2 minor P2-9): a new link in one of these
// files is checked like any other, never let through by the file's name.
const EXEMPT: Record<string, { why: string; links: string[] }> = {
  '../App.tsx': { why: 'the routes themselves', links: ['"/review"', '"/review"'] },
  '../pages/DomainSayItPage.tsx': {
    why: "the Domain's own answers, and the Domain's own scenarios",
    links: ['"/scenarios"', '`/scenarios/${source.packId}/${source.scenarioId}`'],
  },
  '../pages/RolePreparationPage.tsx': {
    why: 'a role page is about no preparation; its one link opens the shared library',
    links: ['"/interview-practice/library"'],
  },
};

/** Links that still drop the preparation. None since Phase 2 (Task 4); kept so a new one is listed
 *  here with its reason, never left unseen. */
const KNOWN_GAPS: string[] = [];
/** Plain on purpose: the open preparation is not the one to name any more. */
// Each the whole target, matched exactly (P2-9): a longer address in the same file is checked.
const PLAIN = [
  "../pages/PreparationNewPage.tsx: '/preparations'", // after creating one, which becomes the header
  '../pages/DomainsPage.tsx: guidePreviewPath(cp.pack_id, cp.latest_version)', // a preview of the Domain's own pin
  '../pages/SearchPage.tsx: `/recordings/${r.id}`', // a take names no preparation (recordings are unscoped, an open product decision)
  "../pages/PreparationEditPage.tsx: '/preparations'", // after deleting the open preparation: there is none to name
];

const LINK = /\b(?:to|href)=(?=[{"'])|\bnavigate\(|\bopen\(/g;
const BUILT = /^\s*(?:(?:withPreview|guideChapterPath|guidePreviewPath|scenarioPath)\(|[`$\w{?!.]*\.basePath\b)/;
const PAIRS: Record<string, string> = { '{': '}', '(': ')', '[': ']' };

/** From an opening bracket at `start`, the text up to its partner (strings and templates skipped). */
function balanced(source: string, start: number): string {
  const stack: string[] = [];
  for (let i = start; i < source.length; i += 1) {
    const c = source[i];
    if (c === '"' || c === "'" || c === '`') {
      const end = source.indexOf(c, i + 1);
      if (end < 0) break;
      // A template's `${…}` can hold brackets; it is skipped whole, like any string.
      i = end;
    } else if (c in PAIRS) stack.push(PAIRS[c]);
    else if (c === stack[stack.length - 1]) {
      stack.pop();
      if (stack.length === 0) return source.slice(start + 1, i);
    }
  }
  return source.slice(start + 1);
}

/** The expression a link names: the braces' or call's contents, or the quoted address after `to=`. */
function targetAt(source: string, at: number, token: string): string {
  const open = at + token.length - (token.endsWith('(') ? 1 : 0);
  const c = source[open];
  if (c === '{' || c === '(') return balanced(source, open);
  const quoted = /^(["'])[^"'\n]*\1/.exec(source.slice(open));
  return quoted ? quoted[0] : '';
}

/** A target that is a bare name: the `const` it names in the same file, or in a component helper when the
 *  file takes it out of an object; else itself. */
function resolved(source: string, target: string): string {
  const name = /^\s*([A-Za-z_]\w*)\s*$/.exec(target)?.[1];
  if (!name) return target;
  const named = new RegExp(`\\bconst ${name}\\s*(?::[^=]+)?=\\s*`);
  const at = named.exec(source);
  if (!at) {
    const taken = new RegExp(`\\bconst \\{[^}]*\\b${name}\\b[^}]*\\}\\s*=`).test(source);
    const helper = taken ? helpers.find((h) => named.test(h)) : undefined;
    return helper ? resolved(helper, target) : target;
  }
  const from = at.index + at[0].length;
  const end = source.indexOf(';', from);
  return source.slice(from, end < 0 ? undefined : end);
}

/** The expression with every `prepLink(…)` call taken out: what is left drops the preparation. */
function withoutPrepLinks(expr: string): string {
  let out = expr;
  for (let at = out.indexOf('prepLink('); at >= 0; at = out.indexOf('prepLink(')) {
    const inner = balanced(out, at + 'prepLink'.length);
    out = `${out.slice(0, at)}KEPT${out.slice(at + 'prepLink('.length + inner.length + 1)}`;
  }
  return out;
}

/** Every address the expression can produce: its start and every ternary or fallback arm. */
function arms(expr: string): string[] {
  const found: string[] = [];
  const ARM = /(?:^|\?|:|\|\||\?\?|,)\s*('\/[^'\n]*'|"\/[^"\n]*"|`\/[^`]*`)/g;
  if (BUILT.test(expr)) found.push(expr.trim());
  for (const m of expr.matchAll(ARM)) found.push(m[1]);
  return found;
}

/** The address a quoted arm spells out, its `${…}` parts as ids. */
function addressOf(arm: string): string | null {
  const written = /^(["'`])(\/.*?)\1$/s.exec(arm.trim())?.[2];
  return written === undefined ? null : written.replace(/\$\{[^}]*\}/g, '1').replace(/[?#].*$/, '');
}

function needsPrep(arm: string): boolean {
  if (BUILT.test(arm)) return true;
  const address = addressOf(arm);
  // "/" is Domain Home, on purpose: what "Home" opens inside a Domain.
  if (address === null || address === '/') return false;
  return routeFor(address) !== null;
}

function unkept(source: string): string[] {
  return [...source.matchAll(LINK)].flatMap((m) => {
    const target = resolved(source, targetAt(source, m.index, m[0]));
    // A call's first argument is the address; `open('/x', 'Label')`'s label is not.
    const expr = m[0].endsWith('(') ? target.split(/,(?![^(]*\))/)[0] : target;
    return arms(withoutPrepLinks(expr)).filter(needsPrep).map((t) => t.replace(/\s+/g, ' ').trim().slice(0, 90));
  });
}

describe('every internal link keeps the open preparation', () => {
  it('every one written as an address goes through prepLink', () => {
    const dropped = Object.entries(sources)
      .flatMap(([file, source]) => {
        const allowed = [...(EXEMPT[file]?.links ?? [])];
        return unkept(source).filter((target) => {
          const at = allowed.indexOf(target);
          if (at === -1) return true;
          allowed.splice(at, 1); // each allowed link once
          return false;
        }).map((target) => `${file}: ${target}`);
      })
      .filter((link) => ![...KNOWN_GAPS, ...PLAIN].includes(link));
    expect(dropped).toEqual([]);
  });

  it('an exempt file or a plain link lets through only its own exact target', () => {
    const plainFile = '../pages/SearchPage.tsx';
    expect(PLAIN.includes(`${plainFile}: \`/recordings/\${r.id}/edit\``)).toBe(false);
    expect(EXEMPT['../pages/RolePreparationPage.tsx'].links).not.toContain('"/interview-practice"');
  });

  it('lists no exemption that no longer applies', () => {
    for (const [file, { links }] of Object.entries(EXEMPT)) {
      expect(sources[file], file).toBeDefined();
      const found = unkept(sources[file]);
      for (const link of links) expect(found, `${file}: ${link}`).toContain(link);
    }
    for (const gap of [...KNOWN_GAPS, ...PLAIN]) {
      const at = gap.indexOf(': ');
      const [file, target] = [gap.slice(0, at), gap.slice(at + 2)];
      expect(unkept(sources[file]), gap).toContain(target);
    }
  });

  it('sees each way a link is written, and only the pages that open without asking', () => {
    for (const link of [
      '<Button to="/learn">', '<Button to={`/roadmaps/${id}`}>', 'onClick={() => navigate(`/roadmaps/${id}/topics/${t}`)}',
      '<Link to={lab.basePath}>', '<Link to={`${lab.basePath}/${e.slug}`}>', '<Link to={guideChapterPath(p, c)}>',
      '<Button to="/settings/ai">', '<Box component="a" href="/settings/ai">', "navigate('/system-design')", '<Link to={`/exam-review/${id}`}>', '<Link to="/recordings">', '<Link to={`/subjects/${id}`}>', '<Link to="/practice">', '<Link to="/question-bank?x=1">',
    ]) expect(unkept(link), link).toHaveLength(1);
    // Checkpoint 2, Important 1: a ternary's arms, a target on the next line, a named const, the overview's helper.
    expect(unkept("<Button to={isMock ? '/exam-setup' : '/practice'}>")).toHaveLength(2);
    expect(unkept("<Button to={\n  isMock\n    ? prepLink('/review')\n    : '/practice?tab=spaced'\n}>")).toEqual(["'/practice?tab=spaced'"]);
    expect(unkept("const exitTo = from ? '/review' : prepLink(`/analytics/area?d=${x}`, id);\n<Button to={exitTo}>")).toEqual(["'/review'"]);
    expect(unkept("action={open('/practice', 'Practice')}")).toEqual(["'/practice'"]);
    // An address taken from a component helper's result, as Home's lab links are (components/home/homeLab.ts).
    expect(unkept('const { labPath, labOpen } = lab;\n<Button to={labPath}>')).toEqual(["'/databricks-sandbox'", "'/lab/adf'"]);
    expect(unkept('const { labPath } = lab;\n<Button to={prepLink(labPath)}>')).toHaveLength(0);
    for (const link of ["<Link to={prepLink('/learn')}>", '<Link to="/">', "<Link to={prepLink(a ? '/review' : '/practice', id)}>", "action={open(prepLink('/learn', id), 'Learn')}"]) {
      expect(unkept(link), link).toHaveLength(0);
    }
  });
});
