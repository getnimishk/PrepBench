// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { useEffect, useState } from 'react';
import { nextDeadline } from '../services/domainHome/clock';
import type { UnfinishedSession } from '../types/subject';

/**
 * Domain Home's clock (D20): `now` in epoch ms, moved when a timed session runs out, so
 * a session that runs out while the page is open turns timed out at its deadline, with
 * no reload and no request. One timer, armed for the earliest future deadline among the
 * timed sessions not yet out of time; it re-arms after each. It also wakes at the learner's
 * local midnight, so "today" moves with no reload (audit M8), and that keeps every wait under a
 * day, well inside setTimeout's limit (audit M7). Coming back to the page (a background tab's
 * timers are throttled) reads the clock again.
 */
/** The next local midnight after `ms`, in epoch ms. */
export function nextLocalMidnight(ms: number): number {
  const d = new Date(ms);
  d.setHours(24, 0, 0, 0);
  return d.getTime();
}

export function useExpiryTick(sessions: UnfinishedSession[]): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const at = nextDeadline(sessions, now);
    const midnight = nextLocalMidnight(now);
    const wake = at === null ? midnight : Math.min(at, midnight);
    // Never earlier than the moment it waited for, even when the timer fires a little early.
    const timer = window.setTimeout(() => setNow(Math.max(Date.now(), wake)), Math.max(0, wake - Date.now()));
    return () => window.clearTimeout(timer);
  }, [sessions, now]);

  useEffect(() => {
    const onVisible = () => { if (document.visibilityState !== 'hidden') setNow(Date.now()); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  return now;
}
