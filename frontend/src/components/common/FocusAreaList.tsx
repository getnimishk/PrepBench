// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { Box, Button } from '@mui/material';
import { usePreparation } from '../../context/PreparationContext';
import type { ContextRef } from '../../services/scope';
import { homeContext } from '../../context/resolvePreparation';
import type { LearningDomain, Subject } from '../../types/subject';
import { Detail } from '../ui/primitives';

export interface HeaderEntry {
  ref: ContextRef;
  name: string;
}

/**
 * Where the learner can work: every live Domain, then every preparation that stands alone. A
 * preparation inside a Domain is reached through its Domain, never chosen alone (navigation
 * design, decision 1). With the Domains unread, a preparation that names one is still in it.
 */
export function headerEntries(preparations: Subject[], domains: LearningDomain[] | null): HeaderEntry[] {
  return [
    ...(domains ?? []).map((d) => ({ ref: { kind: 'domain', id: d.id } as ContextRef, name: d.name })),
    ...preparations.filter((p) => homeContext(p, domains).kind === 'track')
      .map((p) => ({ ref: { kind: 'track', id: p.id } as ContextRef, name: p.name })),
  ];
}

/** The header's choices as a list: choosing one makes it where the learner works and opens its Home. */
export const FocusAreaList: React.FC = () => {
  const { preparations, domains, selectContext } = usePreparation();
  const entries = headerEntries(preparations, domains);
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
