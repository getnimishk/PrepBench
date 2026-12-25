// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import type { Chapter, ContentPackDetail } from '../types/contentPack';

export interface NumberedChapter {
  /** Its place in the whole guide, from 1, whatever group it is in. */
  number: number;
  chapter: Chapter;
}

export interface ChapterSection {
  title: string;
  about: string | null;
  chapters: NumberedChapter[];
}

/**
 * A guide's chapters under its groups (its phases), then "More chapters" for the
 * rest. Empty for a guide that names no groups: it is shown as one list.
 */
export const chapterSections = (pack: Pick<ContentPackDetail, 'chapters' | 'chapter_groups'>): ChapterSection[] => {
  const groups = pack.chapter_groups ?? [];
  if (groups.length === 0) return [];
  const numbered = numberedChapters(pack);
  const grouped = new Set(groups.flatMap((g) => g.chapters));
  const rest = numbered.filter(({ chapter }) => !grouped.has(chapter.id));
  return [
    ...groups.map((g) => ({
      title: g.title,
      about: g.about,
      chapters: numbered.filter(({ chapter }) => g.chapters.includes(chapter.id)),
    })),
    ...(rest.length > 0 ? [{ title: 'More chapters', about: null, chapters: rest }] : []),
  ];
};

export const numberedChapters = (pack: Pick<ContentPackDetail, 'chapters'>): NumberedChapter[] =>
  pack.chapters.map((chapter, i) => ({ number: i + 1, chapter }));
