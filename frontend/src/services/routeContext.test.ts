// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROUTES, routeFor } from './routeContext';

/**
 * Navigation design, Phase 1: every route says what it does with no active preparation, and a page
 * that reads the active preparation must be one that the gate protects (`preparation` or
 * `unowned`). The audit is read from the sources, so a new route or a new reader fails here.
 */
const SRC = join(__dirname, '..');
const APP = readFileSync(join(SRC, 'App.tsx'), 'utf8');

/** Pages that read the active preparation yet aren't protected by the gate, each for a reason. */
const READS_PREPARATION_ALLOWED: Record<string, string> = {
  'pages/HomePage.tsx': 'renders Domain Home itself when no preparation is open',
  'pages/PreparationsPage.tsx': 'only marks which preparation is current',
  'pages/settings/SettingsHome.tsx': 'only names the current preparation',
  'pages/OnboardingPage.tsx': 'its checklist ticks what the current preparation has',
  'pages/SearchPage.tsx': 'with no preparation open, it searches everything',
  'pages/PreparationEditPage.tsx': 'only to tell whether the one it deleted was the one open',
};
/** The shell around every page: it names the context, and never shows a page's work. */
const SHELL_READERS = [
  'components/common/Navbar.tsx',
  'components/common/Sidebar.tsx',
  'components/common/PrepBar.tsx',
  'context/usePrepLink.ts',
];
/** Components embedded in pages, with the routes that hold them. */
const EMBEDDED_READERS: Record<string, string[]> = {
  'components/interview/AnswerConsole.tsx': ['/interview-practice/:questionId/record'],
  // Reads the active preparation only to compare it with the record's own (Phase 2, Task 2).
  'components/common/RecordOwnerCheck.tsx': ['/exam-review/:sessionId', '/subjects/:subjectId', '/question-bank'],
};
/** The owner check protects an `owned` page; on a page that already needs a preparation (the question
 *  bank's linked question) it only compares. Never on a page that needs none. */
const OWNER_CHECK = 'components/common/RecordOwnerCheck.tsx';

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

const rel = (file: string) => relative(SRC, file).split(sep).join('/');

/** True when a `usePreparation()` destructure takes `selected` or `selectedId` (an alias's target doesn't count). */
function readsActivePreparation(source: string): boolean {
  if (/usePreparation\(\)\s*\.\s*(selected|selectedId)\b/.test(source)) return true;
  const destructures = source.matchAll(/\{([^{}]*)\}\s*=\s*usePreparation\(\)/g);
  for (const [, body] of destructures) {
    const keys = body.split(',').map((entry) => entry.split(':')[0].trim());
    if (keys.includes('selected') || keys.includes('selectedId')) return true;
  }
  return false;
}

/** Every `<Route path=… element={<AppLayout|FocusLayout …><X />…}>` with X's file, redirects left out. */
function appRoutes(): { path: string; file: string | null }[] {
  const imports = new Map<string, string>();
  for (const [, names, from] of APP.matchAll(/import\s*\{([^}]+)\}\s*from\s*'\.\/(pages\/[^']+)'/g)) {
    for (const name of names.split(',').map((n) => n.trim()).filter(Boolean)) imports.set(name, `${from}.tsx`);
  }
  return [...APP.matchAll(/<Route\s+path="([^"]+)"\s+element=\{([^\n]*)\}\s*\/>/g)]
    .filter(([, , element]) => !element.includes('<Navigate'))
    .map(([, path, element]) => {
      const page = element.match(/<(?:AppLayout|FocusLayout)[^>]*>\s*<(\w+)/)?.[1];
      return { path, file: page ? imports.get(page) ?? null : null };
    });
}

const needOf = (path: string) => ROUTES.find((r) => r.path === path)?.need;
const isProtected = (path: string) => ['preparation', 'unowned'].includes(needOf(path) ?? '');

describe('route classification', () => {
  it('pages about one record are owned (Phase 2, Task 2)', () => {
    expect(routeFor('/exam-review/9')?.need).toBe('owned');
    expect(routeFor('/subjects/7')?.need).toBe('owned');
    // A sitting in progress is never interrupted by a prompt.
    expect(routeFor('/exam/9')?.need).toBe('global');
  });

  it('every route in App.tsx is classified, and nothing else is', () => {
    const inApp = appRoutes().map((r) => r.path).sort();
    expect(inApp.length).toBe(73);
    expect([...ROUTES.map((r) => r.path)].sort()).toEqual(inApp);
  });

  it('a page that reads the active preparation is classified as needing one', () => {
    const wrong = appRoutes()
      .filter((r) => r.file && readsActivePreparation(readFileSync(join(SRC, r.file), 'utf8')))
      .filter((r) => !isProtected(r.path) && !(r.file! in READS_PREPARATION_ALLOWED))
      .map((r) => `${r.file} at ${r.path} (${needOf(r.path)})`);
    expect(wrong).toEqual([]);
  });

  it('every other file that reads the active preparation is shell or embedded in a classified page', () => {
    const wrong = sourceFiles(SRC)
      .map(rel)
      .filter((file) => !file.startsWith('pages/') && file !== 'context/PreparationContext.tsx')
      .filter((file) => readsActivePreparation(readFileSync(join(SRC, file), 'utf8')))
      .filter((file) => !SHELL_READERS.includes(file)
        && !(EMBEDDED_READERS[file] ?? []).length)
      .concat(Object.entries(EMBEDDED_READERS)
        .filter(([file, paths]) => !paths.every((p) => (file === OWNER_CHECK ? needOf(p) === 'owned' || isProtected(p) : isProtected(p))))
        .map(([file, paths]) => `${file} embedded in ${paths.join(', ')}`));
    expect(wrong).toEqual([]);
  });

  it('the allowlist holds only files that still read it', () => {
    const stale = [...Object.keys(READS_PREPARATION_ALLOWED), ...SHELL_READERS, ...Object.keys(EMBEDDED_READERS)]
      .filter((file) => !readsActivePreparation(readFileSync(join(SRC, file), 'utf8')));
    expect(stale).toEqual([]);
  });

  it('routeFor matches the most specific pattern and returns null for an unknown path', () => {
    expect(routeFor('/lab/kafka/keys')).toEqual({ need: 'domain', transfer: 'pack', params: { slug: 'keys' } });
    expect(routeFor('/interview-practice/sessions/5/report'))
      .toEqual({ need: 'unowned', transfer: null, params: { sessionId: '5' } });
    expect(routeFor('/recordings')).toMatchObject({ need: 'global', transfer: 'page' });
    expect(routeFor('/recordings/5')).toMatchObject({ need: 'unowned', transfer: null });
    expect(routeFor('/')).toMatchObject({ need: 'domain', transfer: null });
    expect(routeFor('/nowhere/at/all')).toMatchObject({ need: 'global', transfer: null });
  });

  it('the detector counts a destructured selected, never an alias of active', () => {
    expect(readsActivePreparation('const { selected, refresh } = usePreparation();')).toBe(true);
    expect(readsActivePreparation('const {\n  selectedId: id,\n} = usePreparation();')).toBe(true);
    expect(readsActivePreparation('const { active: selected } = usePreparation();')).toBe(false);
    expect(readsActivePreparation('const { scope } = usePreparation();')).toBe(false);
  });
});

// Domain navigation Phase 3 (D21): a later reclassification that would gate an unowned paper fails here.
describe('the exam runner and the mock review', () => {
  it('the exam runner and the mock review need no preparation', () => {
    expect(routeFor('/exam/7')?.need).toBe('global');
    expect(routeFor('/exam-review/7')?.need).toBe('owned');
  });
});
