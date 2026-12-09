// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, { useEffect, useState } from 'react';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField, Typography,
} from '@mui/material';
import { apiErrorMessage } from '../../services/apiError';
import { lossesLine } from '../../services/curriculumEdits';
import type { CurriculumDeletePreview } from '../../types/roadmap';

/**
 * Deleting a roadmap, phase or topic (Domains spec §6.6). It reads what would be lost,
 * preparation by preparation, first. With nothing anywhere it is a plain confirmation.
 * With work somewhere it offers Retire, which keeps everything, and deletes only once
 * the name is typed. The server checks the name too, so a stale screen can't delete
 * work it didn't show.
 */
export const CurriculumDeleteDialog: React.FC<{
  open: boolean;
  /** Changes nothing. */
  loadPreview: () => Promise<CurriculumDeletePreview>;
  onDelete: (confirmName: string | undefined) => Promise<void>;
  /** Absent: nothing to retire instead (a phase's topics move or retire in the plan editor). */
  onRetire?: () => Promise<void>;
  onClose: () => void;
}> = ({ open, loadPreview, onDelete, onRetire, onClose }) => {
  const [preview, setPreview] = useState<CurriculumDeletePreview | null>(null);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    setPreview(null); setTyped(''); setError(null);
    loadPreview()
      .then((p) => { if (live) setPreview(p); })
      .catch((err) => { if (live) setError(apiErrorMessage(err, 'Could not read what this would delete.')); });
    return () => { live = false; };
    // Read once per opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const run = async (action: () => Promise<void>, fallback: string) => {
    setBusy(true); setError(null);
    try {
      await action();
    } catch (err) {
      setError(apiErrorMessage(err, fallback));
      // The work may have changed since the list was read: read it again.
      loadPreview().then(setPreview).catch(() => undefined);
    } finally {
      setBusy(false);
    }
  };

  const noun = preview?.kind ?? 'item';
  const named = !!preview && typed.trim() === preview.name;

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth aria-labelledby="curriculum-delete-title">
      <DialogTitle id="curriculum-delete-title">{`Delete ${noun}?`}</DialogTitle>
      <DialogContent>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {!preview && !error && <Typography variant="body2">Checking what this would delete…</Typography>}
        {preview && !preview.has_work && (
          <Typography variant="body1">
            Nothing has been recorded on <strong>{preview.name}</strong> in any preparation. Deleting it cannot be
            undone.
          </Typography>
        )}
        {preview?.has_work && (
          <>
            <Typography variant="body1" sx={{ mb: 1.5 }}>
              <strong>{preview.name}</strong> holds work. Deleting it removes, for good:
            </Typography>
            <Box component="ul" sx={{ m: 0, mb: 2, pl: 3 }}>
              {preview.contexts.filter((c) => lossesLine(c)).map((c) => (
                <Typography component="li" variant="body2" key={`${c.subject_id ?? 'd'}-${c.learning_domain_id ?? ''}-${c.context_name}`}>
                  <strong>{c.context_name}</strong>: {lossesLine(c)}
                </Typography>
              ))}
            </Box>
            {onRetire && (
              <Typography variant="body2" sx={{ mb: 2 }}>
                {`Retire it instead to keep all of this: it leaves your lists and the schedule, and you can restore it
                with everything it had.`}
              </Typography>
            )}
            <TextField
              label={`Type “${preview.name}” to delete it anyway`}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              fullWidth
              autoComplete="off"
            />
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" onClick={onClose}>Cancel</Button>
        {preview?.has_work && onRetire && (
          <Button variant="contained" onClick={() => void run(onRetire, 'Could not retire it. Nothing was changed.')}
            disabled={busy}>
            Retire
          </Button>
        )}
        <Button
          variant="contained"
          color="error"
          disabled={busy || !preview || (preview.has_work && !named)}
          onClick={() => void run(() => onDelete(preview?.has_work ? typed.trim() : undefined),
            'Could not delete it. Nothing was deleted.')}
        >
          Delete
        </Button>
      </DialogActions>
    </Dialog>
  );
};
