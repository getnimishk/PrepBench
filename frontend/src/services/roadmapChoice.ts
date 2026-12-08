// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import type { RoadmapSummary } from '../types/roadmap';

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
 */
export function chooseRoadmap(
  roadmaps: RoadmapSummary[],
  subjectId: number | null,
): { roadmap: RoadmapSummary; linked: boolean } | null {
  const live = roadmaps.filter((r) => r.status_here !== 'archived');
  const rank = (list: RoadmapSummary[]) => [...list].sort((a, b) =>
    Number(b.progress.in_progress_count > 0) - Number(a.progress.in_progress_count > 0)
    || Number(b.progress.completed_count > 0) - Number(a.progress.completed_count > 0)
    || time(b.updated_at) - time(a.updated_at)
    || b.id - a.id);
  if (subjectId != null) {
    const started = rank(live.filter((r) => r.status_here === 'active'));
    if (started.length > 0) return { roadmap: started[0], linked: true };
    const associated = rank(live.filter((r) => (r.associated_subject_ids ?? []).includes(subjectId)));
    if (associated.length > 0) return { roadmap: associated[0], linked: true };
  }
  const unlinked = rank(live.filter(isUnassociated));
  if (unlinked.length > 0) return { roadmap: unlinked[0], linked: false };
  return null;
}
