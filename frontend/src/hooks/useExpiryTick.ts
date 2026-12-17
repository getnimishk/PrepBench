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
 * timed sessions not yet out of time; it re-arms after each. Coming back to the page
 * (a background tab's timers are throttled) reads the clock again.
 */
export function useExpiryTick(sessions: UnfinishedSession[]): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const at = nextDeadline(sessions, now);
    if (at === null) return undefined;
    const timer = window.setTimeout(() => setNow(Math.max(Date.now(), at)), Math.max(0, at - Date.now()));
    return () => window.clearTimeout(timer);
  }, [sessions, now]);

  useEffect(() => {
    const onVisible = () => { if (document.visibilityState !== 'hidden') setNow(Date.now()); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  return now;
}
