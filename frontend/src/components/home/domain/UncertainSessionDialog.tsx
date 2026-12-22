// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, { useEffect, useRef, useState } from 'react';
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle } from '@mui/material';
import { Detail } from '../../ui/primitives';
import { useSessionOpen, type SessionTarget } from './useSessionOpen';

/**
 * A paper whose owner is unclear (D21): `Open…` asks first, and it opens as no one's.
 * Nothing here writes: assigning an owner is not offered.
 */
export const UncertainSessionButton: React.FC<SessionTarget & {
  /** "This paper names no preparation. It could be A's or B's." */
  ownersLine: string;
  timedOutLine: string | null;
}> = ({ ownersLine, timedOutLine, ...target }) => {
  const [show, setShow] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  // Out of time or not, the runner asks before it submits a marked paper: open it either way.
  // A paper found already submitted closes the dialog: there is nothing left to open (audit M10).
  const { state, open } = useSessionOpen({
    ...target, timedOut: true, onSubmitted: (id) => { setShow(false); target.onSubmitted(id); },
  });
  const titleId = `uncertain-${target.sessionId}-title`;
  const wasOpen = useRef(false);
  useEffect(() => {
    if (show) { wasOpen.current = true; return; }
    if (wasOpen.current) { wasOpen.current = false; opener.current?.focus(); }
  }, [show]);
  return (
    <>
      <Button ref={opener} size="small" variant="outlined" onClick={() => setShow(true)}>Open…</Button>
      <Dialog
        open={show}
        onClose={() => setShow(false)}
        aria-labelledby={titleId}
        // Focus goes back to Open… itself, whatever had it before the click.
        disableRestoreFocus
      >
        <DialogTitle id={titleId}>Whose paper is this?</DialogTitle>
        <DialogContent>
          <Box sx={{ display: 'grid', gap: '8px' }}>
            <Detail>{ownersLine}</Detail>
            <Detail>
              PrepBench can&apos;t tell which preparation this paper belongs to. It opens as no one&apos;s, and nothing
              about whose it is changes. Readiness and the review queue already count it for each preparation named.
            </Detail>
            {timedOutLine && <Detail>{timedOutLine}</Detail>}
            {state === 'failed' && <Detail>Couldn&apos;t check the time left on this paper.</Detail>}
          </Box>
        </DialogContent>
        <DialogActions>
          <Button variant="outlined" onClick={() => setShow(false)}>Cancel</Button>
          <Button variant="contained" onClick={open} aria-busy={state === 'checking'} disabled={state === 'checking'}>
            {state === 'checking' ? 'Checking the time left…' : state === 'failed' ? 'Try again' : 'Open it'}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
};
