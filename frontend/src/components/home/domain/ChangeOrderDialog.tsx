// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle } from '@mui/material';
import { setLearningDomainOrder } from '../../../services/api';
import { apiErrorMessage } from '../../../services/apiError';
import { Detail, Pill } from '../../ui/primitives';
import type { DomainTrack } from '../../../types/subject';

/**
 * The learner's order of a Domain's preparations, archived ones included and labelled
 * (D3): each moves with buttons, never by dragging, and Save sends the whole list once.
 */
export const ChangeOrderButton: React.FC<{
  domainId: number;
  tracks: DomainTrack[];
  refresh: () => Promise<void>;
}> = ({ domainId, tracks, refresh }) => {
  const [show, setShow] = useState(false);
  const [order, setOrder] = useState<DomainTrack[]>(tracks);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (show) { wasOpen.current = true; return; }
    if (wasOpen.current) { wasOpen.current = false; opener.current?.focus(); }
  }, [show]);

  const begin = () => { setOrder(tracks); setError(null); setShow(true); };
  const move = (i: number, by: -1 | 1) => setOrder((o) => {
    const next = [...o];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    return next;
  });
  const save = () => {
    setSaving(true);
    setError(null);
    setLearningDomainOrder(domainId, order.map((t) => t.id))
      .then(() => refresh())
      .then(() => setShow(false), (err) => setError(apiErrorMessage(err, "Couldn't save the order.")))
      .finally(() => setSaving(false));
  };

  return (
    <>
      <Button ref={opener} variant="outlined" onClick={begin}>Change order</Button>
      <Dialog
        open={show}
        onClose={() => setShow(false)}
        aria-labelledby={`order-${domainId}-title`}
        disableRestoreFocus
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle id={`order-${domainId}-title`}>Change order</DialogTitle>
        <DialogContent>
          <Detail sx={{ mb: '10px' }}>Your path, the switcher and the sidebar follow this order.</Detail>
          <Box component="ol" aria-label="Order of preparations" sx={{ m: 0, pl: '20px', display: 'grid', gap: '8px' }}>
            {order.map((t, i) => (
              <li key={t.id}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <Box component="span" sx={{ flex: 1 }}>{t.name}</Box>
                  {t.is_archived && <Pill tone="neutral">archived</Pill>}
                  <Button size="small" variant="outlined" disabled={i === 0} onClick={() => move(i, -1)}
                    aria-label={`Move ${t.name} up`}>Up</Button>
                  <Button size="small" variant="outlined" disabled={i === order.length - 1} onClick={() => move(i, 1)}
                    aria-label={`Move ${t.name} down`}>Down</Button>
                </Box>
              </li>
            ))}
          </Box>
          {error && <Alert severity="error" sx={{ mt: '12px' }}>{error}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button variant="outlined" onClick={() => setShow(false)}>Cancel</Button>
          <Button variant="contained" onClick={save} disabled={saving}>Save order</Button>
        </DialogActions>
      </Dialog>
    </>
  );
};
