// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { listNames } from './curriculumEdits';
import type { LearningDomainDeletePreview } from '../types/subject';

/** "1 roadmap", "2 roadmaps". */
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What a delete preview says will happen, one sentence per effect. */
export function deletePreviewLines(p: LearningDomainDeletePreview): string[] {
  const lines: string[] = [];
  lines.push(p.tracks_made_standalone.length > 0
    ? `${listNames(p.tracks_made_standalone)} ${p.tracks_made_standalone.length === 1 ? 'becomes' : 'become'} standalone, with all of ${p.tracks_made_standalone.length === 1 ? 'its' : 'their'} own history.`
    : 'It holds no preparations.');
  if (p.pins_removed > 0 || p.associations_removed > 0) {
    lines.push(`Its ${[
      p.pins_removed > 0 ? plural(p.pins_removed, 'guide pin') : null,
      p.associations_removed > 0 ? plural(p.associations_removed, 'roadmap association') : null,
    ].filter(Boolean).join(' and ')} ${p.pins_removed + p.associations_removed === 1 ? 'is' : 'are'} removed. The guides and roadmaps themselves stay.`);
  }
  if (p.track_enrolments_archived > 0) {
    lines.push(`${plural(p.track_enrolments_archived, 'roadmap')} its preparations had only through it ${p.track_enrolments_archived === 1 ? 'is' : 'are'} archived; Restore on the Roadmaps screen brings ${p.track_enrolments_archived === 1 ? 'it' : 'them'} back.`);
  }
  if (p.outcome === 'tombstone') {
    const h = p.history;
    const held = [
      h.enrolments > 0 ? plural(h.enrolments, 'roadmap enrolment') : null,
      h.learning_attempts > 0 ? plural(h.learning_attempts, 'attempt') : null,
      h.interview_questions > 0 ? plural(h.interview_questions, 'saved answer') : null,
      h.chapter_reads > 0 ? plural(h.chapter_reads, 'chapter mark') : null,
      h.curriculum_changes > 0 ? plural(h.curriculum_changes, 'curriculum change') : null,
    ].filter((x): x is string => x !== null);
    lines.push(`It has history of its own (${listNames(held)}), so it is kept read-only under "Deleted Domains", where that history stays readable.`);
  } else {
    lines.push('It has no history of its own, so it is removed completely.');
  }
  return lines;
}
