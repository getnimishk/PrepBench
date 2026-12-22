// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, { useEffect, useId, useRef } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Alert, Button, CircularProgress } from '@mui/material';
import { answersWord } from '../../services/examOutbox';
import { Actions, Detail, PageHead, Panel } from '../ui/primitives';

/**
 * A paper opened from Domain Home after its time ran out (D22, plan §7.3): nothing is
 * submitted until the learner says so, and only what the server already holds is in it.
 */
export const TimeUpConfirm: React.FC<{
  title: string;
  kind: 'mock' | 'drill';
  /** The server's count from its latest read. */
  savedOnServer: number;
  /** Answers kept on this device from a visit the server couldn't reach: never sent from here. */
  heldOnDevice: number;
  /** The pick the server just refused as late: shown, never kept and never sent (audit M11). */
  refusedPick?: boolean;
  submitting: boolean;
  error: string | null;
  onSubmit: () => void;
}> = ({ title, kind, savedOnServer, heldOnDevice, refusedPick = false, submitting, error, onSubmit }) => {
  // It replaces the question view (on load, or after a refused save), so focus would fall to the
  // page: it goes to the heading, which a screen reader reads with what the server holds and,
  // when there are any, the answers on this device that won't be sent.
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  const savedId = useId();
  const heldId = useId();
  const refusedId = useId();
  const described = [savedId, ...(refusedPick ? [refusedId] : []), ...(heldOnDevice > 0 ? [heldId] : [])].join(' ');
  return (
  <>
    <PageHead
      eyebrow={title}
      title="Time ran out on this paper"
      titleRef={heading}
      titleTabIndex={-1}
      titleDescribedBy={described}
    />
    <Panel component="section" aria-label="What submitting it does" sx={{ maxWidth: 720 }}>
      <Detail id={savedId}>{`${answersWord(savedOnServer)} ${savedOnServer === 1 ? 'is' : 'are'} already saved on the server.`}</Detail>
      <Detail sx={{ mt: '6px' }}>
        {kind === 'mock'
          ? 'Submitting it records the paper with those answers, and it counts as a mock toward readiness.'
          : 'Submitting it records the paper with those answers.'}
      </Detail>
      {refusedPick && (
        <Detail id={refusedId} sx={{ mt: '6px' }}>
          Your last answer wasn&apos;t saved: the server had already called time.
        </Detail>
      )}
      {heldOnDevice > 0 && (
        <Detail id={heldId} sx={{ mt: '6px' }}>
          {`${answersWord(heldOnDevice)} kept on this device ${heldOnDevice === 1 ? "isn't" : "aren't"} saved on the server, and this page won't send them.`}
        </Detail>
      )}
      {error && <Alert severity="error" sx={{ mt: '12px' }}>{error}</Alert>}
      <Actions sx={{ mt: '16px' }}>
        <Button
          variant="contained"
          color="ink"
          onClick={onSubmit}
          disabled={submitting}
          startIcon={submitting ? <CircularProgress aria-hidden size={16} color="inherit" /> : undefined}
        >
          {submitting ? 'Submitting…' : 'Submit saved answers'}
        </Button>
        {/* Home (the Domain's): the paper stays unfinished and kept answers stay on this device. */}
        <Button variant="outlined" component={RouterLink} to="/">Not now</Button>
      </Actions>
    </Panel>
  </>
  );
};
