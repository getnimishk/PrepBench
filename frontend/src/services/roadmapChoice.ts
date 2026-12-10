// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import type { RoadmapSummary } from '../types/roadmap';
import type { Scope } from './scope';

const time = (iso?: string | null) => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(t) ? 0 : t;
};

/** Whether the roadmap is associated with no preparation at all (a loose definition). */
export const isUnassociated = (r: RoadmapSummary) => (r.associated_subject_ids ?? []).length === 0;

/**
 * The roadmap this preparation is working from.
 *
 * One it has started first (`status_here` active), then one associated with it but
 * not started; one that belongs to no preparation only when it has none of its
 * own; never another preparation's, and never one it stopped (archived). Within
 * those, the one with work under way, then the one touched most recently.
 *
 * The context may be a Domain (Domains spec §6.3): its own are the roadmaps associated
 * with it (`status_here` available); a Track also counts one its Domain gives it
 * (inherited). A roadmap a Domain holds is never "no preparation's": the server says
 * which belong to no context at all (`unassociated`).
 */
export function chooseRoadmap(
  roadmaps: RoadmapSummary[],
  subjectId: Scope,
): { roadmap: RoadmapSummary; linked: boolean } | null {
  const live = roadmaps.filter((r) => r.status_here !== 'archived');
  const rank = (list: RoadmapSummary[]) => [...list].sort((a, b) =>
    Number(b.progress.in_progress_count > 0) - Number(a.progress.in_progress_count > 0)
    || Number(b.progress.completed_count > 0) - Number(a.progress.completed_count > 0)
    || time(b.updated_at) - time(a.updated_at)
    || b.id - a.id);
  // `associated_subject_ids` lists Tracks only, so a Domain's own roadmap is told by its status.
  const inDomain = subjectId !== null && typeof subjectId === 'object' && subjectId.kind === 'domain';
  const trackId = typeof subjectId === 'number' ? subjectId : subjectId?.kind === 'track' ? subjectId.id : null;
  const ownHere = (r: RoadmapSummary) => (inDomain
    ? r.status_here === 'available'
    : r.status_here === 'inherited' || (trackId !== null && (r.associated_subject_ids ?? []).includes(trackId)));
  if (subjectId != null) {
    const started = rank(live.filter((r) => r.status_here === 'active'));
    if (started.length > 0) return { roadmap: started[0], linked: true };
    const associated = rank(live.filter(ownHere));
    if (associated.length > 0) return { roadmap: associated[0], linked: true };
  }
  const unlinked = rank(live.filter((r) => isUnassociated(r) && !ownHere(r)));
  if (unlinked.length > 0) return { roadmap: unlinked[0], linked: false };
  return null;
}
