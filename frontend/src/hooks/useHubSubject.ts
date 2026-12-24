// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { useMemo } from 'react';
import { getSubjectCapabilities, UNASSIGNED_CAPABILITIES } from '../services/capabilities';
import type { Subject } from '../types/subject';

/**
 * The preparation a hub page is about, from the freshly read list when it is there.
 *
 * It is the one the provider resolved (navigation design §5.1). An old `?subject=` link --
 * an id or, on the hubs, a slug -- is read and rewritten to `?prep=` there; a hub reads no
 * parameter of its own, so it can never show another preparation. The page passes what
 * `usePreparation()` gives it, so the page is still the file that reads the preparation.
 */
export function useHubSubject(
  { selected, selectedId }: { selected: Subject | null; selectedId: number | null },
  subjects: Subject[],
) {
  const targetSubject = useMemo(() => {
    if (selectedId == null) return null;
    return subjects.find((s) => s.id === selectedId) ?? selected ?? null;
  }, [selectedId, selected, subjects]);
  const targetCapabilities = useMemo(
    () => (targetSubject ? getSubjectCapabilities(targetSubject) : UNASSIGNED_CAPABILITIES),
    [targetSubject],
  );
  return { targetSubject, targetCapabilities };
}
