// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import type { Subject, SubjectContentPack } from '../../types/subject';
import type { ContextReads, DomainHomeInput } from './types';

/** One guide version a context reads, as a key. */
export const pinKey = (p: SubjectContentPack) => `${p.pack_id}@${p.pack_version}`;

/** A context's roadmap details are pending until its list has answered and every active one's detail has. */
function detailsPending(c: ContextReads): boolean {
  if (c.roadmaps === undefined) return true;
  if (c.roadmaps === 'failed') return false;
  return c.roadmaps.filter((r) => r.status_here === 'active').some((r) => c.details?.[r.id] === undefined);
}

/**
 * Which section regions are still waiting on a read (plan §4, "Settled"): each is busy while
 * any read it depends on has neither answered nor failed.
 */
export function sectionsBusy(input: DomainHomeInput): Record<'path' | 'pickUp' | 'study' | 'proven' | 'recent', boolean> {
  const members = input.members.map((m) => ({ m, r: input.reads[m.id] ?? {} }));
  const isCert = (m: Subject) => m.kind === 'certification';
  const d = input.domainReads;
  const roadmapsPending = detailsPending(d) || members.some(({ r }) => detailsPending(r));
  const attemptsPending = d.attempts === undefined || members.some(({ r }) => r.attempts === undefined);
  const unfinishedPending = members.some(({ r }) => r.unfinished === undefined);
  const certPending = members.some(({ m, r }) => isCert(m)
    && (r.reviewCounts === undefined || r.mocks === undefined || r.sittings === undefined));
  const packsPending = Object.values(input.packDetails).some((p) => p === undefined);
  const marksPending = (input.domain.content_packs ?? []).some((p) => d.chapterReads?.[pinKey(p)] === undefined)
    || members.some(({ m, r }) => m.kind === 'skill' && (m.content_packs ?? [])
      .filter((p) => (p.source ?? 'own') === 'own')
      .some((p) => r.chapterReads?.[pinKey(p)] === undefined));
  return {
    path: roadmapsPending || attemptsPending || unfinishedPending || certPending,
    pickUp: roadmapsPending || attemptsPending || unfinishedPending || packsPending,
    study: roadmapsPending || marksPending || input.catalogue === undefined,
    proven: d.evidence === undefined || members.some(({ r }) => r.evidence === undefined),
    recent: roadmapsPending || attemptsPending || certPending
      || d.sayIt === undefined || members.some(({ r }) => r.sayIt === undefined),
  };
}
