// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { describe, expect, it } from 'vitest';
import type { Subject } from '../types/subject';
import { hrefForPreparation, switchTarget, withPrep } from './prepLinks';
import { routeFor } from './routeContext';
import { ASSOCIATE, PLATFORM } from '../test/navFixtures';

const subject = (id: number, kind: 'certification' | 'skill') => ({
  id, name: `Prep ${id}`, slug: `prep-${id}`, kind, learning_domain_id: 2, is_archived: false,
  question_count: kind === 'certification' ? 12 : 0, content_packs: [],
}) as unknown as Subject;
const P = subject(8, 'certification');
const skillWithoutBank = subject(2, 'skill');

describe('withPrep', () => {
  it('adds prep to a bare path', () => {
    expect(withPrep('/question-bank', 7)).toBe('/question-bank?prep=7');
  });
  it('keeps the other query parameters and the fragment', () => {
    expect(withPrep('/question-bank?question=3#top', 7)).toBe('/question-bank?question=3&prep=7#top');
  });
  it('replaces a prep already there', () => {
    expect(withPrep('/question-bank?prep=4', 7)).toBe('/question-bank?prep=7');
  });
  it('replaces subject, never keeping it beside prep', () => {
    expect(withPrep('/?subject=4', 7)).toBe('/?prep=7');
  });
  it('removes prep when given none', () => {
    expect(withPrep('/question-bank?prep=4&x=1', null)).toBe('/question-bank?x=1');
  });
});

// Phase 2, Task 1 (D1): the one rule for a link that names a preparation -- openPreparation's.
describe('hrefForPreparation', () => {
  const standalone = (id: number) => ({ kind: 'track' as const, id });
  it("leaves the standalone header's own addresses plain", () => {
    expect(hrefForPreparation(standalone(5), '/learn', 5)).toBe('/learn');
  });
  it('names another preparation under a standalone header', () => {
    expect(hrefForPreparation(standalone(5), '/learn', 7)).toBe('/learn?prep=7');
  });
  it('names it under a Domain header, and with no header', () => {
    expect(hrefForPreparation({ kind: 'domain', id: 2 }, '/learn', 7)).toBe('/learn?prep=7');
    expect(hrefForPreparation(null, '/learn', 7)).toBe('/learn?prep=7');
  });
  it('always drops subject', () => {
    expect(hrefForPreparation(standalone(5), '/x?subject=4', 7)).toBe('/x?prep=7');
    expect(hrefForPreparation(standalone(5), '/x?subject=5', 5)).toBe('/x');
  });
});

describe('switchTarget', () => {
  it('keeps the page when the other preparation has it', () => {
    expect(switchTarget('/question-bank', P)).toBe('/question-bank?prep=8');
  });
  it('opens the other preparation\'s Home when it lacks the page', () => {
    expect(switchTarget('/question-bank', skillWithoutBank)).toBe('/?prep=2');
  });
  it('opens the other preparation\'s Home from a page tied to one record', () => {
    expect(switchTarget('/exam-review/12', P)).toBe('/?prep=8');
  });
  it('goes from one Preparation Home to the other', () => {
    expect(switchTarget('/', P)).toBe('/?prep=8');
  });
  it('carries none of the previous preparation\'s query parameters', () => {
    const from = new URL('http://x/question-bank?prep=7&question=123');
    expect(switchTarget(from.pathname, P)).toBe('/question-bank?prep=8');
  });
});

// Navigation design, Phase 1 (Review focus 2): only a page the route table marks transferable is
// kept; everything else -- a record, an unclassified path, a page about one roadmap -- opens the
// target's Home.
describe('switchTarget follows the route table', () => {
  const associate = ASSOCIATE as unknown as Subject;
  const platform = PLATFORM as unknown as Subject;
  const withPack = (prep: Subject, packId: string) => ({
    ...prep, content_packs: [{ pack_id: packId, pack_version: 1, latest_version: 1, title: packId, chapter_count: 3, written_scenario_count: 18 }],
  }) as Subject;

  it("an unclassified path goes to the target's Home", () => {
    expect(routeFor('/somewhere-new')?.transfer).toBeNull();
    expect(switchTarget('/somewhere-new', associate)).toBe('/?prep=7');
  });
  it.each(['/exam-review/12', '/interview-practice/sessions/5/report'])("a record page (%s) goes to the target's Home", (path) => {
    expect(switchTarget(path, associate)).toBe('/?prep=7');
  });
  it('a page not marked transferable goes Home even when the target has its section', () => {
    expect(switchTarget('/roadmaps/3', associate)).toBe('/?prep=7');
  });
  it('a transferable page the target supports is kept', () => {
    expect(switchTarget('/question-bank', associate)).toBe('/question-bank?prep=7');
  });
  it('a transferable page the target lacks goes Home', () => {
    expect(switchTarget('/exam-setup', platform)).toBe('/?prep=2');
  });
  it('a pack page goes Home when the target lacks the pack, and is kept when it has it', () => {
    expect(switchTarget('/lab/kafka/keys', platform)).toBe('/?prep=2');
    expect(switchTarget('/scenarios/databricks/s1', withPack(associate, 'databricks'))).toBe('/scenarios/databricks/s1?prep=7');
  });
});

