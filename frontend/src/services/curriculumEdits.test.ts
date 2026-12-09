// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { describe, expect, it } from 'vitest';
import { listNames, lossesLine, needsSharedConfirm } from './curriculumEdits';
import { withRetiredApart } from './api';
import type { RoadmapDetail } from '../types/roadmap';

describe('curriculum edit helpers', () => {
  it('asks before a shared edit only when two or more preparations use the roadmap', () => {
    expect(needsSharedConfirm(undefined)).toBe(false);
    expect(needsSharedConfirm(['ADF'])).toBe(false);
    expect(needsSharedConfirm(['ADF', 'Azure'])).toBe(true);
  });

  it('names preparations as a sentence does', () => {
    expect(listNames(['ADF'])).toBe('ADF');
    expect(listNames(['ADF', 'Azure'])).toBe('ADF and Azure');
    expect(listNames(['A', 'B', 'C'])).toBe('A, B and C');
  });

  it('lists only the losses that are there', () => {
    const none = {
      context_name: 'ADF', topics_in_progress: 0, topics_completed: 0, demonstrations: 0, section_reads: 0,
      private_sections: 0, plan_sheets: 0,
    };
    expect(lossesLine(none)).toBe('');
    expect(lossesLine({ ...none, topics_in_progress: 1, demonstrations: 2, section_reads: 1, plan_sheets: 3 }))
      .toBe('1 topic in progress, 2 demonstrations, 1 section marked read, 3 plan sheets');
    expect(lossesLine({ ...none, topics_skipped_or_noted: 2 })).toBe('2 topics skipped or with notes');
  });

  it('takes retired topics out of every phase and keeps them apart', () => {
    const t = (id: number, retired_at: string | null = null) => ({
      id, roadmap_id: 1, phase_id: 10, order_index: id, title: `T${id}`, status: 'not_started' as const,
      progress_percentage: 0, retired_at,
    });
    const detail = {
      id: 1, title: 'R', progress: {} as RoadmapDetail['progress'], resources: [], sheets: [],
      phases: [{ id: 10, roadmap_id: 1, name: 'P', order_index: 0, topics: [t(1), t(2, '2026-12-09'), t(3)] }],
    } as RoadmapDetail;
    const split = withRetiredApart(detail);
    expect(split.phases[0].topics.map((x) => x.id)).toEqual([1, 3]);
    expect(split.retired_topics?.map((x) => x.id)).toEqual([2]);
  });
});
