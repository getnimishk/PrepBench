// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { Box, Button } from '@mui/material';
import { usePreparation } from '../../context/PreparationContext';
import { headerEntries, type HeaderEntry } from '../../context/resolvePreparation';
import { Detail } from '../ui/primitives';

/** The header's choices as a list: choosing one makes it where the learner works and opens its Home. */
export const FocusAreaList: React.FC = () => {
  const { preparations, domains, domainsRead, selectContext } = usePreparation();
  const entries = headerEntries(preparations, domainsRead ? domains : null);
  const countIn = (id: number) => preparations.filter((p) => p.learning_domain_id === id).length;
  const kindOf = (entry: HeaderEntry) => {
    if (entry.ref.kind === 'domain') {
      const n = countIn(entry.ref.id);
      return `Domain · ${n} ${n === 1 ? 'preparation' : 'preparations'}`;
    }
    const prep = preparations.find((p) => p.id === entry.ref.id);
    return prep?.kind === 'certification' ? 'Certification' : 'Skill';
  };

  if (entries.length === 0) {
    return <Detail>Nothing to work on yet. Create a preparation on My Preparations.</Detail>;
  }
  return (
    <Box
      component="ul"
      aria-label="Where you can work"
      sx={{
        listStyle: 'none', p: 0, m: 0, display: 'grid', gap: '12px',
        gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
      }}
    >
      {entries.map((entry) => (
        <Box component="li" key={`${entry.ref.kind}:${entry.ref.id}`} sx={{ minWidth: 0 }}>
          <Button
            variant="outlined"
            fullWidth
            onClick={() => selectContext(entry.ref)}
            sx={{ justifyContent: 'flex-start', textAlign: 'left' }}
          >
            {entry.name}
          </Button>
          <Detail sx={{ mt: '4px' }}>{kindOf(entry)}</Detail>
        </Box>
      ))}
    </Box>
  );
};
