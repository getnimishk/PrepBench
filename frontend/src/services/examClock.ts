// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

/** A server timestamp in epoch ms. The server stores naive UTC, so one without a
 *  zone is read as UTC. NaN when it can't be read. */
export const serverTimeMs = (iso: string): number => {
  let value = iso.trim();
  if (!value.endsWith('Z') && !/[+-]\d{2}:?\d{2}$/.test(value)) {
    value += 'Z';
  }
  return new Date(value).getTime();
};

/**
 * Time left on a timed session, by the wall clock from its start.
 *
 * One definition for the countdown and for the runner's "is the time up" check,
 * matching how the server enforces the limit. Returns undefined for an untimed
 * session.
 *
 * The server stores naive UTC, so a timestamp without a zone is read as UTC --
 * read as local time, every clock east or west of Greenwich was off by hours.
 *
 * `nowMs` is the moment to read it at; left out, the clock now, as every caller
 * before Domain Home did.
 */
export const remainingSeconds = (
  startISO?: string,
  allowedSecs?: number | null,
  nowMs: number = Date.now(),
): number | undefined => {
  if (!allowedSecs || allowedSecs <= 0) return undefined;
  if (!startISO) return allowedSecs;

  const startMs = serverTimeMs(startISO);
  if (isNaN(startMs)) return allowedSecs;

  const elapsedSecs = Math.floor((nowMs - startMs) / 1000);
  const remaining = allowedSecs - elapsedSecs;
  return remaining > 0 ? remaining : 0;
};
