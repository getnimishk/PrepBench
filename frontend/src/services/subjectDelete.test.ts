// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { describe, expect, it } from 'vitest';
import { deleteSummary } from './subjectDelete';
import type { SubjectDeleteCounts } from '../types/subject';

const none: SubjectDeleteCounts = {
  questions: 0, exam_sessions: 0, enrolments_active: 0, enrolments_archived: 0, topics_in_progress: 0,
  topics_completed: 0, demonstrations: 0, section_reads: 0, private_sections: 0, plan_sheets: 0, chapter_reads: 0, pins: 0,
  learning_attempts_unlinked: 0, interview_questions_unlinked: 0, exam_sittings: 0,
};

describe('deleteSummary', () => {
  it('lists nothing that is not there, and always says what is kept', () => {
    const summary = deleteSummary(none);
    expect(summary.removed).toEqual([]);
    expect(summary.unlinked).toEqual([]);
    expect(summary.kept).toMatch(/Roadmaps themselves/);
  });

  it('names every count the server reports, singular and plural', () => {
    const summary = deleteSummary({
      ...none, questions: 1, exam_sessions: 2, enrolments_active: 1, enrolments_archived: 1,
      topics_in_progress: 2, topics_completed: 1, demonstrations: 1, private_sections: 3, section_reads: 1,
      plan_sheets: 2, chapter_reads: 3, pins: 1, learning_attempts_unlinked: 4, interview_questions_unlinked: 1,
    });
    expect(summary.removed).toEqual([
      '1 question',
      '2 mock or practice sessions',
      'its progress on 2 roadmaps (1 stopped)',
      '3 topics marked in progress or completed',
      '1 demonstration',
      '3 private guide sections',
      '1 section marked read',
      '2 plan sheets',
      '3 chapters marked read',
      '1 attached study guide',
    ]);
    expect(summary.unlinked).toEqual(['4 lab or scenario attempts', '1 saved interview answer']);
  });

  it('lists the exam sittings the delete removes', () => {
    expect(deleteSummary({ ...none, exam_sittings: 1 }).removed).toEqual(['1 exam sitting you recorded']);
    expect(deleteSummary({ ...none, exam_sittings: 3 }).removed).toEqual(['3 exam sittings you recorded']);
  });
});
