// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import type { SubjectDeleteCounts } from '../types/subject';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * What deleting a preparation would do, in the words the confirmation shows, from
 * the server's own counts (Domains spec §6.6). Only what is really there is listed:
 * a line for a zero count would read as a promise about something that does not
 * exist. What is always kept is said every time, because it is what the learner
 * worries about losing.
 */
export function deleteSummary(counts: SubjectDeleteCounts): { removed: string[]; unlinked: string[]; kept: string } {
  const removed: string[] = [];
  if (counts.questions > 0) removed.push(plural(counts.questions, 'question'));
  if (counts.exam_sessions > 0) removed.push(plural(counts.exam_sessions, 'mock or practice session'));
  const enrolments = counts.enrolments_active + counts.enrolments_archived;
  if (enrolments > 0) {
    const stopped = counts.enrolments_archived > 0 ? ` (${counts.enrolments_archived} stopped)` : '';
    removed.push(`its progress on ${plural(enrolments, 'roadmap')}${stopped}`);
  }
  const topics = counts.topics_in_progress + counts.topics_completed;
  if (topics > 0) {
    removed.push(`${plural(topics, 'topic')} marked in progress or completed`);
  }
  if (counts.demonstrations > 0) removed.push(plural(counts.demonstrations, 'demonstration'));
  if (counts.private_sections > 0) removed.push(plural(counts.private_sections, 'private guide section'));
  if (counts.section_reads > 0) removed.push(plural(counts.section_reads, 'section marked read', 'sections marked read'));
  if (counts.plan_sheets > 0) removed.push(plural(counts.plan_sheets, 'plan sheet'));
  if (counts.chapter_reads > 0) removed.push(plural(counts.chapter_reads, 'chapter marked read', 'chapters marked read'));
  if (counts.pins > 0) removed.push(plural(counts.pins, 'attached study guide'));
  if (counts.exam_sittings > 0) {
    removed.push(plural(counts.exam_sittings, 'exam sitting you recorded', 'exam sittings you recorded'));
  }

  const unlinked: string[] = [];
  if (counts.learning_attempts_unlinked > 0) unlinked.push(plural(counts.learning_attempts_unlinked, 'lab or scenario attempt'));
  if (counts.interview_questions_unlinked > 0) unlinked.push(plural(counts.interview_questions_unlinked, 'saved interview answer'));

  return {
    removed,
    unlinked,
    kept: 'Roadmaps themselves, their shared guide sections and reference sheets, and other preparations’ '
      + 'progress are kept.',
  };
}
