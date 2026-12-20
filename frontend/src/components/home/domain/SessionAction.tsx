// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { Box, Button } from '@mui/material';
import { Detail } from '../../ui/primitives';
import { useSessionOpen, type SessionTarget } from './useSessionOpen';

/** A session's action, as a link (so a new tab and the link check still see its address). */
export const SessionAction: React.FC<SessionTarget & {
  label: string;
  variant?: 'contained' | 'outlined';
  color?: 'ink' | 'primary';
}> = ({ label, variant = 'outlined', color, ...target }) => {
  const { state, open } = useSessionOpen(target);
  const onClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    // A new tab or window is the browser's: the runner's own guard protects that paper.
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (state !== 'checking') open();
  };
  return (
    <Box>
      <Button
        component="a"
        href={target.href}
        onClick={onClick}
        variant={variant}
        color={color}
        size="small"
        aria-busy={state === 'checking'}
      >
        {state === 'checking' ? 'Checking the time left…' : label}
      </Button>
      {state === 'failed' && (
        <Box sx={{ display: 'flex', gap: '8px', alignItems: 'center', mt: '6px', flexWrap: 'wrap' }}>
          <Detail component="span">Couldn&apos;t check the time left on this paper.</Detail>
          <Button size="small" variant="outlined" onClick={open}>Try again</Button>
        </Box>
      )}
    </Box>
  );
};
