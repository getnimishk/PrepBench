// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import type { ExamSitting } from '../types/subject';

/**
 * The sitting rule (Domain navigation Phase 3): what the recorded sittings say about
 * a certification today. Only an entry still in effect counts (a corrected one never
 * does), only a pass is a pass, and a pass counts until the end of its `valid_until`
 * day. Dates are `YYYY-MM-DD` strings, `today` the learner's local date, so they
 * compare as strings. A sitting is the learner's record: it never feeds readiness or
 * evidence.
 */

/** Every entry, newest first: by the date sat, then the later entry. */
export function sittingHistory(sittings: ExamSitting[]): ExamSitting[] {
  return [...sittings].sort((a, b) => (a.sat_on === b.sat_on ? b.id - a.id : a.sat_on < b.sat_on ? 1 : -1));
}

const effectivePasses = (sittings: ExamSitting[]) =>
  sittingHistory(sittings).filter((s) => s.effective && s.result === 'passed');

/** The newest pass in effect that has not expired, or null. */
export function currentPass(sittings: ExamSitting[], today: string): ExamSitting | null {
  return effectivePasses(sittings).find((s) => s.valid_until === null || s.valid_until >= today) ?? null;
}

/** The newest expired pass in effect, when there is no current one; else null. */
export function expiredPass(sittings: ExamSitting[], today: string): ExamSitting | null {
  if (currentPass(sittings, today)) return null;
  return effectivePasses(sittings).find((s) => s.valid_until !== null && s.valid_until < today) ?? null;
}
