// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import type { CurriculumContextLosses } from '../types/roadmap';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Does a save of the shared definition ask first (Domains spec §6.5)? Only when two or more preparations use it. */
export const needsSharedConfirm = (usedBy: string[] | undefined): boolean => (usedBy?.length ?? 0) >= 2;

/** "A, B and C" */
export const listNames = (names: string[]): string =>
  (names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/** One preparation's losses from a curriculum delete, in the dialog's words. Only what is there is listed. */
export function lossesLine(c: CurriculumContextLosses): string {
  const parts: string[] = [];
  if (c.topics_in_progress > 0) parts.push(`${plural(c.topics_in_progress, 'topic')} in progress`);
  if (c.topics_completed > 0) parts.push(`${plural(c.topics_completed, 'topic')} completed`);
  if ((c.topics_skipped_or_noted ?? 0) > 0) parts.push(`${plural(c.topics_skipped_or_noted!, 'topic')} skipped or with notes`);
  if (c.demonstrations > 0) parts.push(plural(c.demonstrations, 'demonstration'));
  if (c.private_sections > 0) parts.push(plural(c.private_sections, 'private guide section'));
  if (c.section_reads > 0) parts.push(plural(c.section_reads, 'section marked read', 'sections marked read'));
  if (c.plan_sheets > 0) parts.push(plural(c.plan_sheets, 'plan sheet'));
  return parts.join(', ');
}
