// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getExamDetails } from '../../../services/api';
import { remainingSeconds } from '../../../services/examClock';

/** What opening a session needs to know, and how it reports what the check found. */
export interface SessionTarget {
  sessionId: number;
  title: string;
  /** The finished address, through `usePrepLink()`; a timed session's carries `timeUp=ask`. */
  href: string;
  timed: boolean;
  /** Whether the item already shows its timed-out form. */
  timedOut: boolean;
  /** The id of the item's line, where focus goes when the paper turns out to be out of time. */
  lineId: string;
  /** The paper ran out of time while it showed Continue: the item turns timed out. */
  onExpired: (sessionId: number) => void;
  /** The paper was already submitted: the loader reads the unfinished lists again. */
  onSubmitted: (sessionId: number) => void;
  /** Says something in the page's polite live region. */
  announce: (text: string) => void;
}

export type CheckState = 'idle' | 'checking' | 'failed';

/**
 * Opening a session from Domain Home (D20). An untimed one opens at once. A timed one is
 * read first: the server's `time_up` and the browser's clock both have to show time left
 * for Continue to open it (R8). One that ran out meanwhile is not opened; it turns into
 * its timed-out form and the page says so. One already submitted is not opened either.
 */
export function useSessionOpen(t: SessionTarget): { state: CheckState; open: () => void } {
  const navigate = useNavigate();
  const [state, setState] = useState<CheckState>('idle');
  const [focusLine, setFocusLine] = useState(false);
  const { sessionId, title, href, timed, timedOut, lineId, onExpired, onSubmitted, announce } = t;

  useEffect(() => {
    if (!focusLine) return;
    setFocusLine(false);
    document.getElementById(lineId)?.focus();
  }, [focusLine, lineId]);

  const open = useCallback(() => {
    if (!timed) { navigate(href); return; }
    setState('checking');
    getExamDetails(sessionId).then((d) => {
      setState('idle');
      if (d.status !== 'in_progress' && d.status !== 'paused') {
        announce(`${title} was already submitted.`);
        onSubmitted(sessionId);
        return;
      }
      const out = d.time_up || remainingSeconds(d.start_time, d.time_allowed_seconds ?? undefined) === 0;
      if (out && !timedOut) {
        onExpired(sessionId);
        announce(`Time ran out on ${title}. Nothing was submitted.`);
        setFocusLine(true);
        return;
      }
      navigate(href);
    }, () => setState('failed'));
  }, [timed, navigate, href, sessionId, title, timedOut, onExpired, onSubmitted, announce]);

  return { state, open };
}
