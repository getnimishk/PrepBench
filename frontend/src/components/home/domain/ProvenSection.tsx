// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Link, Typography } from '@mui/material';
import { usePrepLink } from '../../../context/usePrepLink';
import { localDayLabel } from '../../../services/domainHome/model';
import { Detail, Pill } from '../../ui/primitives';
import { DomainSection } from './DomainSection';
import type { DomainHomeModel } from '../../../services/domainHome/types';

/** Proven (D10): what the service levels demonstrated or evidenced, each with its owner; never a total. */
export const ProvenSection: React.FC<{ model: DomainHomeModel; busy: boolean }> = ({ model, busy }) => {
  const prepLink = usePrepLink();
  const unknown = model.provenUnknown;
  if (!busy && model.proven.length === 0 && unknown.length === 0) return null;
  return (
    <DomainSection id="domain-proven" title="Proven" eyebrow="Strongest first" busy={busy}>
      {unknown.length > 0 && (
        <Detail sx={{ mb: '8px' }}>
          Couldn&apos;t read the evidence of {unknown.join(', ')}, so this list may be missing some.
        </Detail>
      )}
      {model.proven.length === 0 ? (busy ? <Detail>Reading your evidence…</Detail> : null) : (
        <Box component="ul" sx={{ m: 0, p: 0, listStyle: 'none', display: 'grid', gap: '10px' }}>
          {model.proven.map((p) => (
            <Box component="li" key={p.key}>
              <Typography variant="subtitle1" component="h3" sx={{ m: 0 }}>
                <Link component={RouterLink} to={prepLink(p.to, p.prepId)}>{p.title}</Link>
              </Typography>
              <Detail>
                <Pill tone={p.level === 'evidenced' ? 'success' : 'accent'}>{p.level}</Pill>
                {' '}{p.owner}{p.at ? ` · ${localDayLabel(p.at)}` : ''} · {p.assessedBy}
              </Detail>
            </Box>
          ))}
        </Box>
      )}
      <Box sx={{ display: 'flex', gap: '12px', flexWrap: 'wrap', mt: '10px' }}>
        {model.allEvidence.map((e) => (
          <Link key={e.label} component={RouterLink} to={prepLink(e.to, e.prepId)}>{e.label}</Link>
        ))}
      </Box>
    </DomainSection>
  );
};
