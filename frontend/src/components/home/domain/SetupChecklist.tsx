// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Link } from '@mui/material';
import { usePrepLink } from '../../../context/usePrepLink';
import { Detail } from '../../ui/primitives';
import type { PathChecklist, StudyChecklist } from '../../../services/domainHome/types';

/** Your path with no active preparation: how to start, and the archived ones by name (D3). */
export const PathChecklistView: React.FC<{ checklist: PathChecklist }> = ({ checklist }) => {
  const prepLink = usePrepLink();
  return (
    <Box>
      <Detail>No preparation here is active yet. To start:</Detail>
      <Box component="ul" sx={{ m: 0, mt: '6px', pl: '18px' }}>
        {checklist.items.map((i) => (
          <li key={i.label}><Link component={RouterLink} to={prepLink(i.to, i.prepId)}>{i.label}</Link></li>
        ))}
      </Box>
      {checklist.archived && (
        <Detail sx={{ mt: '8px' }}>
          <Link component={RouterLink} to={prepLink(checklist.archived.to, checklist.archived.prepId)}>{checklist.archived.label}</Link>
        </Detail>
      )}
    </Box>
  );
};

/** Study with no guide in effect and no roadmap in use (D8): PrepBench's own guides, said plainly. */
export const StudyChecklistView: React.FC<{ checklist: StudyChecklist }> = ({ checklist }) => {
  const prepLink = usePrepLink();
  return (
    <Box>
      <Detail>Nothing to study here yet. PrepBench&apos;s built-in guides:</Detail>
      {checklist.guides === 'loading' ? (
        <Detail sx={{ mt: '6px' }}>Reading PrepBench&apos;s guides…</Detail>
      ) : checklist.guides === 'failed' ? (
        <Detail sx={{ mt: '6px' }}>Couldn&apos;t read PrepBench&apos;s guides.</Detail>
      ) : checklist.guides.length === 0 ? (
        <Detail sx={{ mt: '6px' }}>PrepBench has no built-in guides.</Detail>
      ) : (
        <Box component="ul" sx={{ m: 0, mt: '6px', pl: '18px' }}>
          {checklist.guides.map((g) => (
            <li key={g.packId}><Link component={RouterLink} to={prepLink(g.to, g.prepId)}>{g.title}</Link></li>
          ))}
        </Box>
      )}
      <Detail sx={{ mt: '8px' }}>{checklist.note}</Detail>
      <Detail sx={{ mt: '4px' }}>
        <Link component={RouterLink} to={prepLink(checklist.to, checklist.prepId)}>Pin a guide to this Domain</Link>
      </Detail>
    </Box>
  );
};
