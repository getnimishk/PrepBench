// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import type { UnfinishedSession } from '../../types/subject';
import { remainingSeconds, serverTimeMs } from '../examClock';

/**
 * Whether an unfinished session has run out of time, for Domain Home (Phase 3, R8,
 * D20): when the server said so at the read, or the browser's clock (the runner's
 * own `remainingSeconds`) reaches 0 at `now`. Whichever comes first; an untimed
 * session never runs out.
 */
export function timedOut(s: UnfinishedSession, now: number): boolean {
  // With no recorded start there is no clock to read: only the server can say it ran out.
  return s.time_up || (s.started_at !== null && remainingSeconds(s.started_at, s.time_allowed_seconds, now) === 0);
}

/** When a timed session runs out, in epoch ms, by the same reading of `started_at`. */
function deadline(s: UnfinishedSession): number | null {
  if (!s.time_allowed_seconds || s.time_allowed_seconds <= 0 || s.started_at === null) return null;
  const startMs = serverTimeMs(s.started_at);
  return Number.isNaN(startMs) ? null : startMs + s.time_allowed_seconds * 1000;
}

/** The earliest future deadline among timed sessions not yet timed out, or null. */
export function nextDeadline(sessions: UnfinishedSession[], now: number): number | null {
  let earliest: number | null = null;
  for (const s of sessions) {
    if (timedOut(s, now)) continue;
    const at = deadline(s);
    if (at !== null && at > now && (earliest === null || at < earliest)) earliest = at;
  }
  return earliest;
}

/** The learner's own date for an instant, `YYYY-MM-DD` in the browser's time zone (D16). */
export function localYmd(ms: number): string {
  const d = new Date(ms);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}
