// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { describe, expect, it } from 'vitest';
import { nextDeadline, timedOut, localYmd } from './clock';
import type { UnfinishedSession } from '../../types/subject';

const START = '2026-12-17T10:00:00';
const START_MS = Date.parse('2026-12-17T10:00:00Z');

const session = (over: Partial<UnfinishedSession>): UnfinishedSession => ({
  session_id: 1, subject_id: 7, ownership: 'recorded', possible_subject_ids: [7], title: 'Mock',
  session_kind: 'mock', status: 'in_progress', answered: 3, total: 45, started_at: START,
  time_allowed_seconds: 3600, resumable: true, time_up: false, seconds_remaining: 3600, ...over,
});

describe('the Domain Home clock', () => {
  it("a session the server called timed out stays timed out whatever the browser's clock says", () => {
    expect(timedOut(session({ time_up: true, seconds_remaining: 0 }), START_MS + 1_000)).toBe(true);
  });

  it('a timed session runs out at its deadline by the given now', () => {
    const s = session({});
    expect(timedOut(s, START_MS + 3_599_000)).toBe(false);
    expect(timedOut(s, START_MS + 3_600_000)).toBe(true);
  });

  // CP1 M2: an old or imported row with no start has no clock the browser can read either.
  it('a timed session with no recorded start never runs out and has no deadline', () => {
    const s = session({ started_at: null, seconds_remaining: null });
    expect(timedOut(s, START_MS + 90 * 86_400_000)).toBe(false);
    expect(nextDeadline([s], START_MS)).toBeNull();
  });

  it('an untimed session never runs out', () => {
    const s = session({ time_allowed_seconds: null, seconds_remaining: null, session_kind: 'drill' });
    expect(timedOut(s, START_MS + 90 * 86_400_000)).toBe(false);
  });

  it('nextDeadline is the earliest future deadline, and null when none is left', () => {
    const hour = session({ session_id: 1 });
    const halfHour = session({ session_id: 2, time_allowed_seconds: 1800 });
    const untimed = session({ session_id: 3, time_allowed_seconds: null });
    const serverSaysUp = session({ session_id: 4, time_allowed_seconds: 600, time_up: true });
    expect(nextDeadline([hour, halfHour, untimed, serverSaysUp], START_MS + 60_000)).toBe(START_MS + 1_800_000);
    expect(nextDeadline([hour, halfHour], START_MS + 1_800_000)).toBe(START_MS + 3_600_000);
    expect(nextDeadline([hour, halfHour, untimed], START_MS + 3_600_000)).toBeNull();
    expect(nextDeadline([], START_MS)).toBeNull();
  });
});

describe('localYmd', () => {
  it("is the learner's own date, in the browser's time zone, never UTC's", () => {
    expect(localYmd(new Date(2026, 11, 17, 0, 30).getTime())).toBe('2026-12-17');
    expect(localYmd(new Date(2026, 11, 17, 23, 59).getTime())).toBe('2026-12-17');
    expect(localYmd(new Date(2026, 0, 5, 12, 0).getTime())).toBe('2026-01-05');
  });
});
