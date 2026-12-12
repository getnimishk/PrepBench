// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, { useState } from 'react';
import { Link as RouterLink, useLocation } from 'react-router-dom';
import { Alert, Box, Button } from '@mui/material';
import { usePreparation } from '../../context/PreparationContext';
import { associateRoadmap, startRoadmap } from '../../services/api';
import { apiErrorMessage } from '../../services/apiError';
import type { RoadmapSummary } from '../../types/roadmap';
import { Actions, Note } from '../ui/primitives';
import { usePrepLink } from '../../context/usePrepLink';

/**
 * Says what the roadmap on screen is to the preparation picked in the header, whenever
 * that preparation has no progress on it to show (Domains, phase B). A roadmap is one
 * definition that several preparations can use, each with its own progress (its
 * enrolment), and a roadmap page is reached by its id -- so the page always shows the
 * picked preparation's view, and this note explains when that view is empty:
 *
 *   - stopped here (archived): its progress is kept; Restore brings it back;
 *   - not started here: available to it, nothing recorded yet; Start here;
 *   - linked to no preparation: link it to this one and start;
 *   - another preparation's only: nothing here counts toward the picked one.
 *
 * Nothing is switched for the learner (rule 12): every way out is a button they press.
 * Started here, or no preparation picked (the roadmap itself, no progress), it says nothing.
 */
export const RoadmapOwnerNotice: React.FC<{
  roadmap: Pick<RoadmapSummary, 'id' | 'status_here' | 'associated_subject_ids'>;
  /** Called after Start here / Restore, so the page reads the roadmap again. */
  onChanged?: () => void;
}> = ({ roadmap, onChanged }) => {
  const prepLink = usePrepLink();
  // The picked context: a Track (by id, as before) or a Domain (Domains spec §6.3).
  const { scope, active, openPreparation, preparations } = usePreparation();
  const location = useLocation();
  const selectedId = scope;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const status = roadmap.status_here ?? null;
  if (selectedId == null || status === 'active') return null;

  const inDomain = typeof selectedId === 'object' && selectedId.kind === 'domain';
  const picked = active;
  const pickedName = picked ? picked.name : 'the preparation you picked';

  const act = async (link: boolean) => {
    setBusy(true);
    setError(null);
    try {
      if (link) await associateRoadmap(roadmap.id, selectedId);
      await startRoadmap(roadmap.id, selectedId);
      onChanged?.();
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not start this roadmap here. Nothing was changed.'));
    } finally {
      setBusy(false);
    }
  };

  let message: React.ReactNode;
  let action: React.ReactNode = null;
  if (status === 'archived') {
    message = (
      <>
        <Box component="span" sx={{ fontWeight: 700 }}>You stopped this roadmap in {pickedName}.</Box>{' '}
        Its progress, notes and demonstrations there are kept; restoring brings them all back.
      </>
    );
    // Unlinked since it was stopped: linked here again first, so it is available to restore.
    // A Domain's links aren't listed on the roadmap; linking again is harmless, so it always does.
    const linked = !inDomain && typeof selectedId === 'number' && (roadmap.associated_subject_ids ?? []).includes(selectedId);
    action = <Button variant="outlined" size="small" disabled={busy} onClick={() => void act(!linked)}>Restore</Button>;
  } else if (status === 'available' || status === 'inherited') {
    message = (
      <>
        <Box component="span" sx={{ fontWeight: 700 }}>Not started in {pickedName}.</Box>{' '}
        Start it here to record progress; progress is {pickedName}’s own.
      </>
    );
    action = <Button variant="outlined" size="small" disabled={busy} onClick={() => void act(false)}>Start here</Button>;
  } else if (status === 'unassociated') {
    message = (
      <>
        <Box component="span" sx={{ fontWeight: 700 }}>This roadmap belongs to no preparation.</Box>{' '}
        Link it to {pickedName} to record progress there.
      </>
    );
    action = (
      <Button variant="outlined" size="small" disabled={busy} onClick={() => void act(true)}>
        Link to {picked ? picked.name : 'it'} and start
      </Button>
    );
  } else {
    // Associated with other preparations only.
    const owners = (roadmap.associated_subject_ids ?? [])
      .map((id) => preparations.find((p) => p.id === id))
      .filter((p): p is NonNullable<typeof p> => p != null);
    const owner = owners[0] ?? null;
    message = (
      <>
        <Box component="span" sx={{ fontWeight: 700 }}>
          This roadmap belongs to {owner ? owner.name : 'another preparation'}, not {pickedName}.
        </Box>{' '}
        Nothing here counts toward {picked ? picked.name : 'the one you picked'}.
      </>
    );
    action = owner && (
      <Button variant="outlined" size="small" onClick={() => openPreparation(owner.id, location.pathname)}>Switch to {owner.name}</Button>
    );
  }

  return (
    <Note role="status" sx={{ mb: '16px' }}>
      {message}
      <Actions sx={{ mt: '10px' }}>
        {action}
        <Button variant="outlined" size="small" component={RouterLink} to={prepLink('/roadmaps')}>
          {picked ? `Open ${picked.name}'s roadmaps` : 'Open your roadmaps'}
        </Button>
      </Actions>
      {error && <Alert severity="error" sx={{ mt: '10px' }}>{error}</Alert>}
    </Note>
  );
};
