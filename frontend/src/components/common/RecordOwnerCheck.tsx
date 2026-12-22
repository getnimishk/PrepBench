// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, { useEffect, useRef } from 'react';
import { Link as RouterLink, useLocation } from 'react-router-dom';
import { Box, Button, Typography } from '@mui/material';
import { usePreparation } from '../../context/PreparationContext';
import { usePrepLink } from '../../context/usePrepLink';
import { LoadingState } from './States';
import { Note, PageHead } from '../ui/primitives';
import type { Subject } from '../../types/subject';

/**
 * Whose a record is, as far as the page knows it: the record's preparation; null for a record that
 * belongs to none (an old sitting); undefined while it is still being read; 'unavailable' when it
 * could not be read.
 */
export type RecordOwner = Subject | null | undefined | 'unavailable';

/**
 * A page about one record (a mock review, a preparation's overview) is shown only under the record's
 * own preparation (navigation design, Phase 2). The address can be stale, mistyped or from another
 * context; the gate has already handled one naming a preparation elsewhere or none that exists, and
 * this handles the rest: a valid preparation that isn't the record's, or none. It never sets the
 * context: "Open it there" goes through `openPreparation`, and the resolver decides as for any link.
 */
export const RecordOwnerCheck: React.FC<{
  what: string;
  owner: RecordOwner;
  /** Reads the owner again, offered when it couldn't be read. */
  onRetry?: () => void;
  /** Inside a page of its own (a question opened from a link): the notice only, without a page title. */
  inline?: boolean;
  children: React.ReactNode;
}> = ({ what, owner, onRetry, inline = false, children }) => {
  const { provided, selectedId, preparations, openPreparation } = usePreparation();
  const { pathname, search } = useLocation();
  const prepLink = usePrepLink();
  // "Open it there" inside the same Domain keeps the page mounted, so nothing else moves focus,
  // and the button it was on goes: it moves to the page's heading once the record shows (P2-4).
  const opening = useRef(false);
  const shown = owner !== undefined && owner !== null && owner !== 'unavailable' && owner.id === selectedId;
  useEffect(() => {
    if (!shown || !opening.current) return undefined;
    opening.current = false;
    const frame = requestAnimationFrame(() => {
      const main = document.getElementById('main-content');
      const target = main?.querySelector<HTMLElement>('h1') ?? main;
      if (target && target !== main && !target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
      target?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [shown]);

  // Outside a provider (unit tests of a page alone), as the gate does: the page.
  if (provided === false) return <>{children}</>;
  if (owner === undefined) return <LoadingState label={`Checking whose ${what} this is…`} />;
  if (owner === null) {
    return (
      <>
        <Note role="status" sx={{ mb: 2 }}>{`This ${what} belongs to no preparation.`}</Note>
        {children}
      </>
    );
  }
  if (owner !== 'unavailable' && owner.id === selectedId) return <>{children}</>;

  const title = what.charAt(0).toUpperCase() + what.slice(1);
  const live = owner !== 'unavailable' && preparations.some((p) => p.id === owner.id);
  let body: React.ReactNode;
  if (owner === 'unavailable') {
    body = (
      <>
        <Typography sx={{ fontWeight: 700, mb: onRetry ? 1 : 0 }}>{`Whose ${what} this is could not be read.`}</Typography>
        {onRetry && <Button variant="outlined" size="small" onClick={onRetry}>Retry</Button>}
      </>
    );
  } else if (!live && !owner.is_archived) {
    body = <Typography sx={{ fontWeight: 700 }}>{`This ${what} belongs to a preparation that is no longer available.`}</Typography>;
  } else if (!live) {
    body = (
      <>
        <Typography sx={{ fontWeight: 700, mb: 1 }}>{`This ${what} belongs to ${owner.name}, which is archived.`}</Typography>
        <Button variant="outlined" size="small" component={RouterLink} to={prepLink('/preparations')}>My Preparations</Button>
      </>
    );
  } else {
    body = (
      <>
        <Typography sx={{ fontWeight: 700, mb: 1 }}>{`This ${what} belongs to ${owner.name}.`}</Typography>
        <Button variant="contained" size="small" onClick={() => { opening.current = true; openPreparation(owner.id, `${pathname}${search}`); }}>
          Open it there
        </Button>
      </>
    );
  }
  if (inline) return <Note role="status" sx={{ mb: 2 }}>{body}</Note>;
  return (
    <Box>
      <PageHead title={title} />
      <Note role="status">{body}</Note>
    </Box>
  );
};
