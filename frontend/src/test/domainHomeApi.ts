// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { vi } from 'vitest';

/**
 * The API functions Domain Home calls, as mocks, for its page tests. A test file mocks
 * `services/api` with `apiModule` and sets answers on `api`; `resetDomainHomeApi()` gives
 * every read an empty answer.
 */
const NAMES = [
  'getScopedRoadmaps', 'getRoadmap', 'getEvidence', 'getLearningAttempts', 'getUnfinishedSessions', 'getReviewCounts',
  'getMockHistory', 'getSittings', 'getChapterReads', 'getContentPack', 'getContentPacks', 'getInterviewQuestions',
  'getExamDetails', 'finishExam', 'recordSitting', 'setLearningDomainOrder', 'post', 'put', 'patch',
] as const;
type Name = (typeof NAMES)[number];

export const api = Object.fromEntries(NAMES.map((n) => [n, vi.fn()])) as Record<Name, ReturnType<typeof vi.fn>>;

export const apiModule = Object.fromEntries(
  NAMES.map((n) => [n, (...a: unknown[]) => (api[n] as (...x: unknown[]) => unknown)(...a)]),
);

export function resetDomainHomeApi(): void {
  for (const f of Object.values(api)) f.mockReset();
  api.getScopedRoadmaps.mockResolvedValue([]);
  api.getRoadmap.mockImplementation((id: number) => Promise.resolve({ id, phases: [] }));
  api.getEvidence.mockResolvedValue({ subject_id: null, counts: {}, items: [] });
  api.getLearningAttempts.mockResolvedValue([]);
  api.getUnfinishedSessions.mockResolvedValue([]);
  api.getReviewCounts.mockResolvedValue({ unreviewed: 0, spaced_due: 0 });
  api.getMockHistory.mockResolvedValue([]);
  api.getSittings.mockResolvedValue([]);
  api.getChapterReads.mockResolvedValue([]);
  api.getContentPack.mockImplementation((p: string, v: number) => Promise.resolve({ pack_id: p, version: v, scenario_levels: [] }));
  api.getContentPacks.mockResolvedValue([]);
  api.getInterviewQuestions.mockResolvedValue({ items: [], total: 0, skip: 0, limit: 500 });
}

/** How many reads the page has made so far, across every read function. */
export function readCount(): number {
  return (['getScopedRoadmaps', 'getRoadmap', 'getEvidence', 'getLearningAttempts', 'getUnfinishedSessions',
    'getReviewCounts', 'getMockHistory', 'getSittings', 'getChapterReads', 'getContentPack', 'getContentPacks',
    'getInterviewQuestions', 'getExamDetails'] as Name[]).reduce((n, k) => n + api[k].mock.calls.length, 0);
}
