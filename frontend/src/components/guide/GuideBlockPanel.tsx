// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, { useState } from 'react';
import { Button, Table, TableBody, TableCell, TableContainer, TableHead, TableRow } from '@mui/material';
import type { GuideBlock } from '../../types/contentPack';
import { InlineMarkdown } from '../common/Explanation';
import { Panel, PanelHead, Section } from '../ui/primitives';

/** One section of a chapter or a hands-on lab: its heading, its text (`children`) and its table. */
export const GuideBlockPanel: React.FC<{
  block: GuideBlock;
  anchor: string;
  /** What the table belongs to when the section has no heading. */
  of: string;
  first?: boolean;
  /** Closed until the learner opens it: a lab's answers. Needs a heading, which stays in view. */
  hidden?: boolean;
  children?: React.ReactNode;
}> = ({ block: b, anchor, of, first = false, hidden = false, children }) => {
  const [open, setOpen] = useState(false);
  return (
    <Section sx={first ? { mt: 0 } : undefined}>
      <Panel component="section" aria-labelledby={b.heading ? anchor : undefined}>
        {b.heading && <PanelHead title={b.heading} titleId={anchor} />}
        {hidden && (
          <Button variant="outlined" aria-expanded={open} aria-label={`${open ? 'Hide' : 'Show'}: ${b.heading ?? of}`} onClick={() => setOpen(!open)} sx={{ mb: open ? '12px' : 0 }}>
            {open ? 'Hide' : 'Show'}
          </Button>
        )}
        {(!hidden || open) && children}
        {(!hidden || open) && b.table && (
          <TableContainer
            tabIndex={0}
            role="region"
            aria-label={`${b.heading ?? of}: table, scrollable`}
            sx={{ mt: b.md ? '12px' : 0 }}
          >
            <Table size="small">
              <TableHead>
                <TableRow>{b.table.head.map((h, j) => <TableCell key={`${h}-${j}`}><InlineMarkdown text={h} /></TableCell>)}</TableRow>
              </TableHead>
              <TableBody>
                {b.table.rows.map((r) => (
                  <TableRow key={r.join('|')}>{r.map((cell, j) => <TableCell key={`${j}-${cell}`}><InlineMarkdown text={cell} /></TableCell>)}</TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Panel>
    </Section>
  );
};
