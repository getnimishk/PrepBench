// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, { useCallback, useMemo, useState } from 'react';
import { Box } from '@mui/material';
import { usePreparation } from '../../context/PreparationContext';
import { useDomainHomeData } from '../../hooks/useDomainHomeData';
import { useExpiryTick } from '../../hooks/useExpiryTick';
import { localYmd } from '../../services/domainHome/clock';
import { sectionsBusy } from '../../services/domainHome/busy';
import { buildDomainHome } from '../../services/domainHome/model';
import type { DomainHomeInput, KnownPreparation } from '../../services/domainHome/types';
import type { SubjectCapabilityProfile } from '../../types/capabilities';
import type { LearningDomain, Subject, UnfinishedSession } from '../../types/subject';
import { DomainHeader } from './domain/DomainHeader';
import { PathSection } from './domain/PathSection';
import { PickUpSection } from './domain/PickUpSection';
import { ProvenSection } from './domain/ProvenSection';
import { RecentSection } from './domain/RecentSection';
import { StudySection } from './domain/StudySection';

const NO_PREPARATIONS: KnownPreparation[] = [];
/** Sessions the server said ran out while the page showed Continue (D20, R8): shown timed out from then on. */
function withExpired(input: DomainHomeInput, expired: Set<number>): DomainHomeInput {
  if (expired.size === 0) return input;
  const reads = Object.fromEntries(Object.entries(input.reads).map(([id, r]) => [id, {
    ...r,
    unfinished: Array.isArray(r.unfinished)
      ? r.unfinished.map((s) => (expired.has(s.session_id) ? { ...s, time_up: true } : s))
      : r.unfinished,
  }]));
  return { ...input, reads };
}

/**
 * A Domain's own Home (Domain navigation Phase 3, plan §7.2): its path through its
 * preparations, what is unfinished, what to study, what is proven and what happened
 * recently. Each preparation stays itself: nothing is added up across them (decision 12).
 * Every action is a link through `usePrepLink()`, naming the preparation it belongs to.
 */
export const DomainHome: React.FC<{
  domain: LearningDomain;
  /** The active preparations, in the Domain's order. */
  tracks: Subject[];
  capabilities: SubjectCapabilityProfile;
  /** The archived members, in the Domain's order: for Change order and the all-archived line. */
  archived?: Subject[];
}> = ({ domain, tracks, capabilities, archived }) => {
  const { preparations, refresh } = usePreparation();
  const archivedMembers = useMemo(() => archived ?? [], [archived]);
  const { input, reload } = useDomainHomeData(domain, tracks, archivedMembers, preparations ?? NO_PREPARATIONS);
  const [expired, setExpired] = useState<Set<number>>(() => new Set());
  const [said, setSaid] = useState('');

  const sessions = useMemo<UnfinishedSession[]>(
    () => tracks.flatMap((t) => {
      const u = input.reads[t.id]?.unfinished;
      return Array.isArray(u) ? u : [];
    }),
    [tracks, input.reads],
  );
  const now = useExpiryTick(sessions);
  const today = localYmd(now);
  const shown = useMemo(() => withExpired(input, expired), [input, expired]);
  const model = useMemo(() => buildDomainHome(shown, today, now), [shown, today, now]);
  const busy = sectionsBusy(input);

  const onExpired = useCallback((id: number) => setExpired((s) => new Set(s).add(id)), []);
  // A paper submitted elsewhere: read the unfinished lists again, so it leaves the page.
  const onSubmitted = useCallback(() => reload(), [reload]);
  // The same words twice in a row still have to be heard: clear the region first.
  const announce = useCallback((text: string) => {
    setSaid('');
    window.setTimeout(() => setSaid(text), 50);
  }, []);
  const handlers = { today, onExpired, onSubmitted, announce, onSittingSaved: reload };

  return (
    <Box>
      <DomainHeader domain={domain} header={model.header} refresh={refresh} />
      <Box role="status" aria-live="polite" sx={{ position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
        {said}
      </Box>
      <PathSection model={model} input={shown} busy={busy.path} {...handlers} />
      <PickUpSection items={model.pickUp} unknown={model.pickUpUnknown} busy={busy.pickUp}
        onExpired={onExpired} onSubmitted={onSubmitted} announce={announce} />
      <StudySection domain={domain} model={model} capabilities={capabilities} members={tracks} busy={busy.study} />
      <ProvenSection model={model} busy={busy.proven} />
      <RecentSection model={model} busy={busy.recent} />
    </Box>
  );
};
