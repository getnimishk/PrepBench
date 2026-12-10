// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Box, Button } from '@mui/material';
import { Detail, Panel, PanelHead } from '../ui/primitives';
import { getLearningDomains } from '../../services/api';
import type { Scope } from '../../services/scope';
import { apiErrorMessage } from '../../services/apiError';
import type { LearningDomain } from '../../types/subject';
import type { Loaded } from './usePortfolioScopes';

/**
 * "Deleted Domains" on Workspace and Evidence (Domains spec §6.11): a deleted
 * Domain that held history is kept read-only, and its own work is still shown here,
 * one Domain at a time, read on request. Nothing is drawn when there are none.
 */
export function DeletedDomains<T>({ load, what, render }: {
  load: (scope: Scope) => Promise<T>;
  what: string;
  render: (domain: LearningDomain, state: Loaded<T>, retry: () => void) => React.ReactNode;
}) {
  const [tombstones, setTombstones] = useState<LearningDomain[]>([]);
  const [open, setOpen] = useState<number | null>(null);
  const [state, setState] = useState<Loaded<T>>({ status: 'loading' });
  const [reload, setReload] = useState(0);
  const seq = useRef(0);

  useEffect(() => {
    let live = true;
    getLearningDomains(true)
      .then((all) => { if (live) setTombstones(all.filter((d) => d.deleted_at)); })
      // The group is extra; failing to list it leaves the page as it is.
      .catch(() => { if (live) setTombstones([]); });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (open === null) return;
    const mine = ++seq.current;
    setState({ status: 'loading' });
    load({ kind: 'domain', id: open })
      .then((data) => { if (mine === seq.current) setState({ status: 'ready', data }); })
      .catch((err) => {
        if (mine === seq.current) setState({ status: 'error', message: apiErrorMessage(err, `${what} did not load.`) });
      });
  }, [open, load, what, reload]);

  const retry = useCallback(() => setReload((n) => n + 1), []);

  if (tombstones.length === 0) return null;
  const shown = tombstones.find((d) => d.id === open) ?? null;
  return (
    <Panel component="section" aria-labelledby="deleted-domains" soft sx={{ mb: '18px' }}>
      <PanelHead title="Deleted Domains" titleId="deleted-domains">
        <Detail>Domains you deleted that held work. Their work is kept, read-only, and never mixed with anything else.</Detail>
      </PanelHead>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: '8px', mb: shown ? '14px' : 0 }}>
        {tombstones.map((d) => (
          <Button
            key={d.id}
            variant={open === d.id ? 'contained' : 'outlined'}
            aria-pressed={open === d.id}
            onClick={() => setOpen(open === d.id ? null : d.id)}
          >
            {d.name}
          </Button>
        ))}
      </Box>
      {shown && render(shown, state, retry)}
    </Panel>
  );
}
