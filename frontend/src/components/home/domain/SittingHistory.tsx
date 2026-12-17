// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { Box, Button } from '@mui/material';
import { dayLabel } from '../../../services/domainHome/model';
import { sittingHistory } from '../../../services/sittings';
import { Detail } from '../../ui/primitives';
import type { ExamSitting } from '../../../types/subject';

/**
 * A certification's recorded sittings, newest first. A corrected entry stays, struck
 * through with the day it was corrected, so its state is never shown by colour alone.
 */
export const SittingHistory: React.FC<{
  name: string;
  sittings: ExamSitting[];
  onCorrect: (s: ExamSitting) => void;
}> = ({ name, sittings, onCorrect }) => {
  if (sittings.length === 0) return null;
  return (
    <Box component="ul" aria-label={`Sittings of ${name}`} sx={{ m: 0, mt: '8px', pl: '18px', display: 'grid', gap: '4px' }}>
      {sittingHistory(sittings).map((s) => {
        const text = `Sat ${dayLabel(s.sat_on)}: ${s.result === 'passed' ? 'Passed' : 'Not passed'}`
          + `${s.valid_until ? `, valid until ${dayLabel(s.valid_until)}` : ''}`;
        return (
          <li key={s.id}>
            {s.effective ? (
              <Box sx={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                <Detail component="span">{text}{s.note ? ` · ${s.note}` : ''}</Detail>
                <Button size="small" variant="text" onClick={() => onCorrect(s)} aria-label={`Correct this entry: ${text}`}>
                  Correct this entry
                </Button>
              </Box>
            ) : (
              <Detail component="span">
                <del>{text}</del>{s.corrected_on ? ` corrected on ${dayLabel(s.corrected_on)}` : ' corrected'}
              </Detail>
            )}
          </li>
        );
      })}
    </Box>
  );
};
