// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import type { ContentPackDetail } from '../types/contentPack';

type Chapter = ContentPackDetail['chapters'][number];

const ALIGNMENT_HEADING = 'Roadmap alignment';

/**
 * A chapter's text and its "Roadmap alignment" block, which says which roadmap topics the chapter
 * covers. The server reads that block wherever it sits, so the page shows it in its own tab.
 */
export function splitChapter(chapter: Chapter) {
  const alignment = chapter.blocks.find((b) => b.heading === ALIGNMENT_HEADING) ?? null;
  return { alignment, body: chapter.blocks.filter((b) => b !== alignment) };
}

/** The anchor of a section, by its place in the chapter's text. */
export const sectionAnchor = (index: number): string => `block-${index}`;
