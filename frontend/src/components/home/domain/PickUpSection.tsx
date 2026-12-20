// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Button, Typography } from '@mui/material';
import { usePrepLink } from '../../../context/usePrepLink';
import { localDayLabel } from '../../../services/domainHome/model';
import { Detail } from '../../ui/primitives';
import { DomainSection } from './DomainSection';
import { SessionAction } from './SessionAction';
import type { StepHandlers } from './StepCard';
import { UncertainSessionButton } from './UncertainSessionDialog';
import type { PickUpItem } from '../../../services/domainHome/types';

const lineIdOf = (key: string) => `pickup-${key.replace(/[^A-Za-z0-9_-]/g, '-')}`;

/** Pick up here: everything else unfinished, newest first, each with its owner and since when. */
export const PickUpSection: React.FC<{
  items: PickUpItem[];
  unknown: string[];
  busy: boolean;
} & Omit<StepHandlers, 'today' | 'onSittingSaved'>> = ({ items, unknown, busy, onExpired, onSubmitted, announce }) => {
  const prepLink = usePrepLink();
  // Nothing unfinished, and nothing it couldn't read: once settled, the section goes.
  if (!busy && items.length === 0 && unknown.length === 0) return null;
  return (
    <DomainSection id="domain-pickup" title="Pick up here" eyebrow="Unfinished" busy={busy}>
      {!busy && unknown.length > 0 && (
        <Detail sx={{ mb: '8px' }}>
          Couldn&apos;t read everything of {unknown.join(', ')}, so this list may be missing some.
        </Detail>
      )}
      {items.length === 0 ? (
        <Detail>{busy ? 'Reading what you left unfinished…' : 'Nothing else unfinished that could be read.'}</Detail>
      ) : (
        <Box component="ul" sx={{ m: 0, p: 0, listStyle: 'none', display: 'grid', gap: '10px' }}>
          {items.map((item) => {
            const lineId = lineIdOf(item.key);
            const href = prepLink(item.to, item.prepId);
            const s = item.session;
            const timedOutLine = item.lines.find((l) => l.startsWith('Time ran out')) ?? null;
            return (
              <Box component="li" key={item.key} sx={{ borderTop: '1px solid', borderColor: 'divider', pt: '10px' }}>
                <Typography variant="subtitle1" component="h3" sx={{ m: 0 }}>{item.title}</Typography>
                <Detail>
                  {item.owner ?? 'Ownership unclear'}
                  {item.since ? ` · since ${localDayLabel(item.since)}` : ''}
                </Detail>
                <Box id={lineId} tabIndex={-1} sx={{ outline: 'none' }}>
                  {item.lines.map((l) => <Detail key={l}>{l}</Detail>)}
                </Box>
                <Box sx={{ mt: '6px' }}>
                  {s && s.uncertain ? (
                    <UncertainSessionButton
                      sessionId={s.id} title={item.title} href={href} timed={s.timed} timedOut={s.timedOut} lineId={lineId}
                      ownersLine={item.lines[0] ?? ''} timedOutLine={timedOutLine}
                      onExpired={onExpired} onSubmitted={onSubmitted} announce={announce}
                    />
                  ) : s ? (
                    <SessionAction
                      sessionId={s.id} title={item.title} href={href} timed={s.timed} timedOut={s.timedOut} lineId={lineId}
                      label={item.actionLabel} onExpired={onExpired} onSubmitted={onSubmitted} announce={announce}
                    />
                  ) : (
                    <Button size="small" variant="outlined" component={RouterLink} to={href}>{item.actionLabel}</Button>
                  )}
                </Box>
              </Box>
            );
          })}
        </Box>
      )}
    </DomainSection>
  );
};
