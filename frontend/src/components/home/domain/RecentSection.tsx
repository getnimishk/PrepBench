// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Button, Link } from '@mui/material';
import { usePrepLink } from '../../../context/usePrepLink';
import { localDayLabel } from '../../../services/domainHome/model';
import { Detail } from '../../ui/primitives';
import { DomainSection } from './DomainSection';
import type { DomainHomeModel } from '../../../services/domainHome/types';

/** Recent: learning events only, never an import; collapsed until asked for. */
export const RecentSection: React.FC<{ model: DomainHomeModel; busy: boolean }> = ({ model, busy }) => {
  const prepLink = usePrepLink();
  const [show, setShow] = useState(false);
  const unknown = model.recentUnknown;
  if (!busy && model.recent.length === 0 && unknown.length === 0) return null;
  return (
    <DomainSection id="domain-recent" title="Recent" busy={busy}>
      {unknown.length > 0 && (
        <Detail sx={{ mb: '6px' }}>
          Couldn&apos;t read everything of {unknown.join(', ')}, so this list may be missing some.
        </Detail>
      )}
      {model.recent.length > 0 && (
        <Button
          size="small"
          variant="text"
          aria-expanded={show}
          aria-controls="domain-recent-list"
          onClick={() => setShow((v) => !v)}
        >
          {show ? 'Hide recent activity' : `Show recent activity (${model.recent.length})`}
        </Button>
      )}
      {show && (
        <Box component="ul" id="domain-recent-list" sx={{ m: 0, mt: '8px', pl: '18px', display: 'grid', gap: '4px' }}>
          {model.recent.map((r) => (
            <li key={r.key}>
              {r.to ? <Link component={RouterLink} to={prepLink(r.to, r.prepId)}>{r.title}</Link> : r.title}
              <Detail component="span"> · {r.owner} · {localDayLabel(r.at)}</Detail>
            </li>
          ))}
        </Box>
      )}
    </DomainSection>
  );
};
