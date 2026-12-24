// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { Box } from '@mui/material';
import { Note } from '../ui/primitives';
import { MONO_STACK } from '../../theme/tokens';

/** A drawing the guide could not show: why, and the source it came from. */
export const DiagramError: React.FC<{ what: string; reason?: string; source: string }> = ({ what, reason, source }) => (
  <Box sx={{ my: '14px' }}>
    <Note role="alert">
      <b>{what} could not be rendered:</b> {reason}
    </Note>
    <Box
      component="pre"
      sx={{
        mt: '8px',
        p: '11px 12px',
        borderRadius: '9px',
        bgcolor: 'pb.surface2',
        border: '1px solid',
        borderColor: 'divider',
        fontFamily: MONO_STACK,
        fontSize: (t) => t.typography.pxToRem(12),
        color: 'text.secondary',
        overflowX: 'auto',
        whiteSpace: 'pre-wrap',
      }}
    >
      <code>{source}</code>
    </Box>
  </Box>
);

/**
 * A drawing in a box that scrolls sideways, with anything that belongs under it.
 *
 * It fits the column, but is never larger than the drawing's own width, and never so small
 * that its text cannot be read: below that, the box scrolls instead.
 */
export const DiagramFigure: React.FC<{
  src?: string;
  alt: string;
  minWidth?: string;
  maxWidth?: string;
  children?: React.ReactNode;
}> = ({ src, alt, minWidth, maxWidth, children }) => (
  <Box component="figure" sx={{ m: 0, my: '16px', maxWidth: '100%' }}>
    <Box
      tabIndex={0}
      role="region"
      aria-label={alt}
      sx={{
        overflowX: 'auto',
        maxWidth: '100%',
        borderRadius: '8px',
        '&:focus-visible': {
          outline: '2px solid',
          outlineColor: 'pb.accent',
        },
      }}
    >
      <Box
        component="img"
        src={src}
        alt={alt}
        sx={{ display: 'block', width: '100%', minWidth, maxWidth, height: 'auto' }}
      />
    </Box>
    {children}
  </Box>
);
