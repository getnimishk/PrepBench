// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { describe, expect, it } from 'vitest';
import { currentPass, expiredPass, sittingHistory } from './sittings';
import type { ExamSitting } from '../types/subject';

let nextId = 1;
const sitting = (over: Partial<ExamSitting>): ExamSitting => ({
  id: nextId++, subject_id: 7, sat_on: '2026-06-01', result: 'passed', valid_until: null, supersedes_id: null,
  note: null, created_at: '2026-06-01T10:00:00', effective: true, superseded_by_id: null, corrected_on: null,
  ...over,
});

describe('the sitting rule', () => {
  it('a superseded pass never counts', () => {
    const pass = sitting({ effective: false, superseded_by_id: 99 });
    const correction = sitting({ id: 99, result: 'failed', supersedes_id: pass.id });
    expect(currentPass([correction, pass], '2026-07-01')).toBeNull();
    expect(expiredPass([correction, pass], '2026-07-01')).toBeNull();
  });

  it('a pass valid until today still counts, and the day after it is expired', () => {
    const pass = sitting({ valid_until: '2026-12-17' });
    expect(currentPass([pass], '2026-12-17')).toEqual(pass);
    expect(expiredPass([pass], '2026-12-17')).toBeNull();
    expect(currentPass([pass], '2026-12-18')).toBeNull();
    expect(expiredPass([pass], '2026-12-18')).toEqual(pass);
  });

  it('a failed sitting is never a pass', () => {
    const failed = sitting({ result: 'failed' });
    expect(currentPass([failed], '2026-07-01')).toBeNull();
    expect(expiredPass([failed], '2026-07-01')).toBeNull();
  });

  it('with an expired and a newer current pass, the current one wins', () => {
    const old = sitting({ sat_on: '2023-05-01', valid_until: '2025-05-01' });
    const renewed = sitting({ sat_on: '2025-04-20', valid_until: '2027-04-20' });
    expect(currentPass([renewed, old], '2026-07-01')).toEqual(renewed);
    expect(expiredPass([renewed, old], '2026-07-01')).toBeNull();
  });

  it('no sittings: no pass', () => {
    expect(currentPass([], '2026-07-01')).toBeNull();
    expect(expiredPass([], '2026-07-01')).toBeNull();
    expect(sittingHistory([])).toEqual([]);
  });

  it('the history is every entry, newest first, superseded ones included', () => {
    const a = sitting({ sat_on: '2024-01-01' });
    const b = sitting({ sat_on: '2025-01-01', effective: false, superseded_by_id: 500 });
    const c = sitting({ id: 500, sat_on: '2025-01-01', supersedes_id: b.id });
    expect(sittingHistory([a, b, c]).map((s) => s.id)).toEqual([c.id, b.id, a.id]);
  });
});
