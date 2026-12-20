// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useDomainHomeData } from './useDomainHomeData';
import { cert, domain, skill } from '../services/domainHome/fixtures';
import type { Subject, SubjectContentPack } from '../types/subject';

const NAMES = [
  'getScopedRoadmaps', 'getRoadmap', 'getEvidence', 'getLearningAttempts', 'getUnfinishedSessions', 'getReviewCounts',
  'getMockHistory', 'getSittings', 'getChapterReads', 'getContentPack', 'getContentPacks', 'getInterviewQuestions',
  'getHomeSummary',
] as const;
const api = Object.fromEntries(NAMES.map((n) => [n, vi.fn()])) as Record<(typeof NAMES)[number], ReturnType<typeof vi.fn>>;
vi.mock('../services/api', () => Object.fromEntries(
  ['getScopedRoadmaps', 'getRoadmap', 'getEvidence', 'getLearningAttempts', 'getUnfinishedSessions', 'getReviewCounts',
    'getMockHistory', 'getSittings', 'getChapterReads', 'getContentPack', 'getContentPacks', 'getInterviewQuestions',
    'getHomeSummary'].map((n) => [n, (...a: unknown[]) => (api as Record<string, (...x: unknown[]) => unknown>)[n](...a)]),
));

const pin = (pack_id: string, version: number, source: 'own' | 'domain' = 'own'): SubjectContentPack => ({
  pack_id, pack_version: version, latest_version: version, title: pack_id, chapter_count: 5, source,
});

const D = { kind: 'domain', id: 50 };

beforeEach(() => {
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
});

const settled = (input: ReturnType<typeof useDomainHomeData>['input']) =>
  input.catalogue !== undefined && input.domainReads.evidence !== undefined
  && Object.values(input.reads).every((r) => r.unfinished !== undefined && r.evidence !== undefined);

describe('useDomainHomeData', () => {
  it('fires the reads each member and the Domain need, and certification reads only for certifications', async () => {
    api.getScopedRoadmaps.mockImplementation((scope: unknown) => Promise.resolve(
      scope === 6 ? [{ id: 11, status_here: 'active' }, { id: 12, status_here: 'available' }] : [],
    ));
    const members = [skill(6, 'Platform', { content_packs: [pin('kafka', 2), pin('adf', 3, 'domain')] }), cert(4, 'CCDAK')];
    const { result } = renderHook(() => useDomainHomeData(domain({ content_packs: [pin('adf', 3)] }), members, [], []));
    await waitFor(() => expect(settled(result.current.input)).toBe(true));
    await waitFor(() => expect(result.current.input.reads[6].details?.[11]).toBeDefined());

    expect(api.getScopedRoadmaps.mock.calls.map((c) => c[0])).toEqual([6, 4, D]);
    expect(api.getRoadmap.mock.calls).toEqual([[11, 6]]);
    expect(api.getEvidence.mock.calls.map((c) => c[0])).toEqual([6, 4, D]);
    expect(api.getLearningAttempts.mock.calls.map((c) => c[0])).toEqual([
      { subject_id: 6 }, { subject_id: 4 }, { learning_domain_id: 50 },
    ]);
    expect(api.getInterviewQuestions.mock.calls.map((c) => c[0])).toEqual([
      { subject_id: 6, limit: 500 }, { subject_id: 4, limit: 500 }, { learning_domain_id: 50, limit: 500 },
    ]);
    expect(api.getUnfinishedSessions.mock.calls.map((c) => c[0])).toEqual([6, 4]);
    expect(api.getReviewCounts.mock.calls.map((c) => c[0])).toEqual([4]);
    expect(api.getMockHistory.mock.calls.map((c) => c[0])).toEqual([4]);
    expect(api.getSittings.mock.calls.map((c) => c[0])).toEqual([4]);
    expect(api.getChapterReads.mock.calls).toEqual([[D, 'adf', 3], [6, 'kafka', 2]]);
    expect(api.getContentPacks).toHaveBeenCalledTimes(1);
    expect(api.getHomeSummary).not.toHaveBeenCalled();
  });

  it('an archived member is never read', async () => {
    const old = skill(9, 'Old', { is_archived: true });
    const { result } = renderHook(() => useDomainHomeData(domain(), [cert(4, 'CCDAK')], [old], []));
    await waitFor(() => expect(settled(result.current.input)).toBe(true));
    for (const f of Object.values(api)) {
      for (const call of f.mock.calls) expect(JSON.stringify(call)).not.toMatch(/(^|[^0-9])9([^0-9]|$)/);
    }
    expect(result.current.input.archivedMembers).toEqual([{ id: 9, name: 'Old' }]);
    expect(result.current.input.reads[9]).toBeUndefined();
  });

  it('a failed read marks only its part failed', async () => {
    api.getReviewCounts.mockRejectedValue(new Error('boom'));
    const { result } = renderHook(() => useDomainHomeData(domain(), [cert(4, 'CCDAK')], [], []));
    await waitFor(() => expect(result.current.input.reads[4].reviewCounts).toBe('failed'));
    await waitFor(() => expect(settled(result.current.input)).toBe(true));
    expect(result.current.input.reads[4].sittings).toEqual([]);
    expect(result.current.input.reads[4].unfinished).toEqual([]);
  });

  it('switching to another Domain applies only the newest answers', async () => {
    let releaseFirst: (v: unknown) => void = () => {};
    api.getUnfinishedSessions.mockImplementation((id: number) => (id === 4
      ? new Promise((resolve) => { releaseFirst = resolve; })
      : Promise.resolve([])));
    const first: Subject[] = [cert(4, 'CCDAK')];
    const second: Subject[] = [cert(7, 'PSM I', { learning_domain_id: 51 })];
    const { result, rerender } = renderHook(({ d, m }) => useDomainHomeData(d, m, [], []), {
      initialProps: { d: domain(), m: first },
    });
    rerender({ d: domain({ id: 51, name: 'Agile' }), m: second });
    await waitFor(() => expect(settled(result.current.input)).toBe(true));
    await act(async () => { releaseFirst([{ session_id: 1 }]); });
    expect(result.current.input.domain.id).toBe(51);
    expect(Object.keys(result.current.input.reads)).toEqual(['7']);
    expect(JSON.stringify(result.current.input)).not.toContain('"session_id":1');
  });

  it("loads a pack's detail only when that pack has scenario work", async () => {
    api.getLearningAttempts.mockImplementation((p: { subject_id?: number }) => Promise.resolve(p.subject_id === 6 ? [
      { attempt_uid: 's6:kafka@2:lag:check-0', subject_id: 6, challenge_id: 'kafka/lag/check/0', scenario_fingerprint: 'pack_version=2' },
      { attempt_uid: 's6:adf@1:x:check-0', subject_id: 6, challenge_id: 'adf/x/check/0', scenario_fingerprint: 'pack_version=1' },
    ] : []));
    const members = [skill(6, 'Platform', { content_packs: [pin('kafka', 2), pin('databricks', 2), pin('adf', 3)] })];
    const { result } = renderHook(() => useDomainHomeData(domain(), members, [], []));
    await waitFor(() => expect(result.current.input.packDetails['kafka@2']).toBeDefined());
    expect(api.getContentPack.mock.calls).toEqual([['kafka', 2]]);
  });

  it('a member that disappears mid-load marks its part failed', async () => {
    const gone = Object.assign(new Error('Not Found'), { response: { status: 404 } });
    for (const n of ['getScopedRoadmaps', 'getEvidence', 'getLearningAttempts', 'getUnfinishedSessions', 'getReviewCounts',
      'getMockHistory', 'getSittings', 'getInterviewQuestions'] as const) {
      api[n].mockImplementation((arg: unknown) => (arg === 4 || (arg as { subject_id?: number })?.subject_id === 4
        ? Promise.reject(gone) : Promise.resolve(n === 'getInterviewQuestions' ? { items: [] } : n === 'getReviewCounts'
          ? { unreviewed: 0, spaced_due: 0 } : n === 'getEvidence' ? { items: [] } : [])));
    }
    const { result } = renderHook(() => useDomainHomeData(domain(), [cert(4, 'CCDAK'), skill(6, 'ADF')], [], []));
    await waitFor(() => expect(result.current.input.reads[4].unfinished).toBe('failed'));
    const r = result.current.input.reads;
    await waitFor(() => expect(r[4].roadmaps).toBe('failed'));
    expect([r[4].evidence, r[4].attempts, r[4].sittings, r[4].mocks, r[4].reviewCounts]).toEqual(Array(5).fill('failed'));
    await waitFor(() => expect(result.current.input.reads[6].unfinished).toEqual([]));
  });

  it('reload re-fetches', async () => {
    const { result } = renderHook(() => useDomainHomeData(domain(), [cert(4, 'CCDAK')], [], []));
    await waitFor(() => expect(settled(result.current.input)).toBe(true));
    expect(api.getUnfinishedSessions).toHaveBeenCalledTimes(1);
    api.getUnfinishedSessions.mockResolvedValue([{ session_id: 3 }]);
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.input.reads[4].unfinished).toEqual([{ session_id: 3 }]));
    expect(api.getUnfinishedSessions).toHaveBeenCalledTimes(2);
  });

  it('passes the preparations through, with the archived members known by name', async () => {
    const preps = [{ id: 4, name: 'CCDAK', is_archived: false, learning_domain_id: 50 }];
    const { result } = renderHook(() => useDomainHomeData(domain(), [cert(4, 'CCDAK')], [skill(9, 'Old')], preps));
    expect(result.current.input.preparations).toEqual(preps);
    expect(result.current.input.archivedMembers).toEqual([{ id: 9, name: 'Old' }]);
  });
});
