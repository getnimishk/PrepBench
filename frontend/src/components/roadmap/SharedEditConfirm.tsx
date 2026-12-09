// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from '@mui/material';
import { listNames } from '../../services/curriculumEdits';

/**
 * The shared-edit warning (Domains spec §6.5): a roadmap's definition is one for every
 * preparation using it, so a save that changes it asks first, naming them. There is no
 * "just here" option. `extra` is said under the names (a criterion edit says older
 * demonstrations keep the wording they met).
 */
export const SharedEditConfirm: React.FC<{
  open: boolean;
  usedBy: string[];
  what: string;
  extra?: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}> = ({ open, usedBy, what, extra, busy, onCancel, onConfirm }) => (
  <Dialog open={open} onClose={onCancel} maxWidth="xs" fullWidth aria-labelledby="shared-edit-title">
    <DialogTitle id="shared-edit-title">Change it for every preparation?</DialogTitle>
    <DialogContent>
      <Typography variant="body2" sx={{ mb: extra ? 1.5 : 0 }}>
        {`${listNames(usedBy)} use this roadmap. ${what} changes for all of them.`}
      </Typography>
      {extra && <Typography variant="body2">{extra}</Typography>}
    </DialogContent>
    <DialogActions>
      <Button onClick={onCancel}>Cancel</Button>
      <Button variant="contained" onClick={onConfirm} disabled={busy}>Save for all</Button>
    </DialogActions>
  </Dialog>
);
