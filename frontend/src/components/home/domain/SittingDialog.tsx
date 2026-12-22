// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, { useEffect, useState } from 'react';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControl, FormControlLabel, FormLabel,
  Radio, RadioGroup, TextField,
} from '@mui/material';
import { recordSitting } from '../../../services/api';
import { apiErrorMessage } from '../../../services/apiError';
import type { ExamSitting } from '../../../types/subject';

/**
 * Records an exam sitting for one certification, or corrects one (`corrects`): a
 * correction is a new entry that supersedes the old, which is never edited (D4, spec
 * call 7). `today` is the learner's local date, passed in, never read here (D16).
 */
export const SittingDialog: React.FC<{
  open: boolean;
  /** The opener handles focus on close (its button may be gone after a correction). */
  disableRestoreFocus?: boolean;
  subjectId: number;
  name: string;
  today: string;
  corrects?: ExamSitting | null;
  onClose: () => void;
  onSaved: (s: ExamSitting) => void;
}> = ({ open, subjectId, name, today, corrects = null, onClose, onSaved, disableRestoreFocus = false }) => {
  const [satOn, setSatOn] = useState('');
  const [result, setResult] = useState<'passed' | 'failed' | ''>('');
  const [validUntil, setValidUntil] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSatOn(corrects?.sat_on ?? '');
    setResult(corrects?.result ?? '');
    setValidUntil(corrects?.valid_until ?? '');
    setNote(corrects?.note ?? '');
    setError(null);
  }, [open, corrects]);

  const save = () => {
    if (!satOn) { setError('Enter the date you sat the exam.'); return; }
    if (satOn > today) { setError("The date sat can't be after today."); return; }
    if (!result) { setError('Choose Passed or Not passed.'); return; }
    setSaving(true);
    setError(null);
    recordSitting(subjectId, {
      sat_on: satOn,
      result,
      valid_until: result === 'passed' && validUntil ? validUntil : null,
      note: note.trim() ? note.trim() : null,
      supersedes_id: corrects?.id ?? null,
    }).then((s) => { onSaved(s); onClose(); }, (err) => setError(apiErrorMessage(err, "Couldn't save this sitting.")))
      .finally(() => setSaving(false));
  };

  const titleId = `sitting-dialog-${subjectId}`;
  return (
    <Dialog open={open} onClose={onClose} aria-labelledby={titleId} fullWidth maxWidth="xs" disableRestoreFocus={disableRestoreFocus}>
      <DialogTitle id={titleId}>{corrects ? `Correct a sitting of ${name}` : `Record a sitting of ${name}`}</DialogTitle>
      <DialogContent>
        <Box sx={{ display: 'grid', gap: '14px', pt: '4px' }}>
          <TextField
            id={`${titleId}-sat-on`}
            label="Date sat"
            type="date"
            value={satOn}
            onChange={(e) => setSatOn(e.target.value)}
            slotProps={{ htmlInput: { max: today } }}
          />
          <FormControl>
            <FormLabel id={`${titleId}-result`}>Result</FormLabel>
            <RadioGroup
              row
              aria-labelledby={`${titleId}-result`}
              value={result}
              onChange={(e) => setResult(e.target.value as 'passed' | 'failed')}
            >
              <FormControlLabel value="passed" control={<Radio />} label="Passed" />
              <FormControlLabel value="failed" control={<Radio />} label="Not passed" />
            </RadioGroup>
          </FormControl>
          {result === 'passed' && (
            <TextField
              id={`${titleId}-valid-until`}
              label="Valid until (optional)"
              type="date"
              value={validUntil}
              onChange={(e) => setValidUntil(e.target.value)}
            />
          )}
          <TextField id={`${titleId}-note`} label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
          {error && <Alert severity="error">{error}</Alert>}
        </Box>
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={save} disabled={saving}>Save sitting</Button>
      </DialogActions>
    </Dialog>
  );
};
