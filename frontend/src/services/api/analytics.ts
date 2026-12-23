// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { ScoreTrendPoint, DomainMasteryItem, DomainDetail } from '../../types/analytics';
import { api } from './client';

// Analytics API
// getDashboardOverview() was here. Home was its last caller, and Home no
// longer needs it: the weak-topic list it fetched was a second opinion from
// a different population than the readiness rule's, which is how two pages
// came to disagree about the same domain. The endpoint stays -- it is still
// the aggregate the analytics service exposes -- but nothing in the client
// asks for it.

/** Scored sessions over time. One preparation's when `subjectId` is given. */
export const getScoreTrends = async (subjectId?: number | null) => {
  const res = await api.get<ScoreTrendPoint[]>(`/analytics/score-trends`, {
    params: subjectId ? { subject_id: subjectId } : undefined,
  });
  return res.data;
};

/** Accuracy by area over every answer. One preparation's when `subjectId` is given. */
export const getDomainPerformance = async (subjectId?: number | null) => {
  const res = await api.get<DomainMasteryItem[]>(`/analytics/domain-performance`, {
    params: subjectId ? { subject_id: subjectId } : undefined,
  });
  return res.data;
};

/** One area of one preparation. 404 when the preparation has nothing in it. */
export const getDomainDetail = async (subjectId: number, domain: string) => {
  const res = await api.get<DomainDetail>(`/analytics/domain-detail`, {
    params: { subject_id: subjectId, domain },
  });
  return res.data;
};
