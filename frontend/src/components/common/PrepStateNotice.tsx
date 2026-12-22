// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Button, Typography } from '@mui/material';
import { usePreparation } from '../../context/PreparationContext';
import { usePrepLink } from '../../context/usePrepLink';
import { getSubjectCapabilities } from '../../services/capabilities';
import { withPrep } from '../../services/prepLinks';
import { Note, Panel, PanelHead } from '../ui/primitives';
import { isNavKeySupported, type NavKey } from './navigation';

/**
 * What a page says when the address's preparation can't be shown here (navigation design §5.2).
 *
 * 'elsewhere': the preparation belongs to another Domain, or stands alone, so opening it would
 * change where the learner works -- which only their click does. 'unknown': it doesn't exist
 * (deleted, archived, or a mistyped link), and nothing is picked in its place.
 */
export const PrepStateNotice: React.FC<{
  /** Called after the learner confirms opening the preparation elsewhere (the gate moves focus). */
  onConfirmed?: () => void;
}> = ({ onConfirmed }) => {
  const { prepState, elsewhere, confirmElsewhere, domain, context, preparations, archivedPrep } = usePreparation();
  const prepLink = usePrepLink();

  if (prepState === 'elsewhere' && elsewhere) {
    const { prep, domain: home, inDomain } = elsewhere;
    // A preparation in a Domain whose name can't be read (the Domains failed to load) is
    // still in a Domain: never described as standalone.
    let sentence = `This page is for ${prep.name}, which stands on its own.`;
    let action = `Open ${prep.name}`;
    if (home) {
      sentence = `This page is for ${prep.name}, in ${home.name}.`;
      action = `Open it in ${home.name}`;
    } else if (inDomain) {
      sentence = `This page is for ${prep.name}, in another Domain.`;
      action = 'Open it there';
    }
    return (
      <Note role="status">
        <Typography sx={{ fontWeight: 700, mb: 1 }}>{sentence}</Typography>
        <Button
          variant="contained"
          size="small"
          onClick={() => { onConfirmed?.(); confirmElsewhere(); }}
        >
          {action}
        </Button>
      </Note>
    );
  }

  if (prepState === 'unknown' && archivedPrep) {
    return (
      <Note role="status">
        <Typography sx={{ fontWeight: 700, mb: 1 }}>{`${archivedPrep.name} is archived.`}</Typography>
        <Button variant="outlined" size="small" component={RouterLink} to={prepLink('/preparations')}>My Preparations</Button>
      </Note>
    );
  }

  if (prepState === 'unknown') {
    const headerName = domain?.name
      ?? (context?.kind === 'track' ? preparations.find((p) => p.id === context.id)?.name : undefined);
    return (
      <Note role="status">
        <Typography sx={{ fontWeight: 700, mb: 1 }}>This preparation no longer exists.</Typography>
        <Button variant="outlined" size="small" component={RouterLink} to="/">
          {headerName ? `Go to ${headerName} Home` : 'Choose where to work'}
        </Button>
      </Note>
    );
  }

  return null;
};

/**
 * "Which preparation?" -- a page that needs one, opened in a Domain with none open: the
 * Domain's preparations that have the page, each a link that carries it. Nothing is opened
 * for the learner (navigation design §5.2, prepState 'none'). A page outside the rail
 * (`navKey` null) lists every preparation in the Domain.
 */
export const WhichPreparation: React.FC<{ navKey: NavKey | null; path: string }> = ({ navKey, path }) => {
  const { domain, preparations } = usePreparation();
  if (!domain) return null;
  // In the learner's order: the Domain's tracks come sorted by position, as PrepBar lists them.
  const supporting = domain.tracks
    .map((t) => preparations.find((p) => p.id === t.id))
    .filter((p): p is NonNullable<typeof p> => p !== undefined)
    .filter((p) => navKey === null || isNavKeySupported(navKey, getSubjectCapabilities(p), p, 'track'));

  return (
    <Panel>
      <PanelHead title="Which preparation?" titleComponent="h2" />
      {supporting.length === 0 ? (
        <Typography color="text.secondary">No preparation in {domain.name} has this page.</Typography>
      ) : (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
          {supporting.map((p) => (
            <Button key={p.id} variant="outlined" component={RouterLink} to={withPrep(path, p.id)}>
              {p.name}
            </Button>
          ))}
        </Box>
      )}
    </Panel>
  );
};
