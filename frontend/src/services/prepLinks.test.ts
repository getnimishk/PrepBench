// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { describe, expect, it } from 'vitest';
import type { Subject } from '../types/subject';
import { isRecordRoute, switchTarget, withPrep } from './prepLinks';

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

describe('isRecordRoute', () => {
  it.each(['/exam-review/12', '/exam/12', '/interview-practice/sessions/3'])('%s is tied to one record', (path) => {
    expect(isRecordRoute(path)).toBe(true);
  });
  it('a question bank is not', () => {
    expect(isRecordRoute('/question-bank')).toBe(false);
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
