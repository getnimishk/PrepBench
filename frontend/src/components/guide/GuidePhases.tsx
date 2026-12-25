// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Button } from '@mui/material';
import { usePrepLink } from '../../context/usePrepLink';
import type { ContentPackDetail } from '../../types/contentPack';
import type { ChapterSection, NumberedChapter } from '../../services/chapterGroups';
import { withPreview } from '../../services/packSource';
import { Detail, Panel, PanelHead, Row } from '../ui/primitives';

/** One chapter in a guide's list. `aside` is what the page knows about it, such as a read mark. */
export const ChapterRow: React.FC<{
  packId: string; entry: NumberedChapter; preview?: number | null; aside?: React.ReactNode;
}> = ({ packId, entry: { number, chapter: c }, preview = null, aside }) => {
  const prepLink = usePrepLink();
  return (
    <Row
      title={`${number} · ${c.title}`}
      detail={c.summary}
      action={(
        <Box sx={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {aside}
          <Button
            size="small"
            variant="outlined"
            component={RouterLink}
            to={prepLink(withPreview(`/learn/guides/${packId}/${c.id}`, preview))}
            aria-label={`Read chapter ${number}: ${c.title}`}
          >
            Read
          </Button>
        </Box>
      )}
    />
  );
};

/**
 * A guide's phases, each in its own panel. The Study Library and the guide page both show this, so the
 * two can't differ. Chapters only: practice lives in the Learning Lab, and a chapter links to its own.
 */
export const GuidePhases: React.FC<{
  pack: ContentPackDetail;
  sections: ChapterSection[];
  preview?: number | null;
  aside?: (chapterId: string) => React.ReactNode;
}> = ({ pack, sections, preview = null, aside }) => (
  <Box sx={{ display: 'grid', gap: '16px' }}>
    {sections.map((s, i) => {
      const id = `guide-${pack.pack_id}-group-${i}`;
      return (
        <Panel key={s.title} component="section" aria-labelledby={id}>
          <PanelHead title={s.title} titleId={id}>{s.about && <Detail>{s.about}</Detail>}</PanelHead>
          {s.chapters.map((entry) => (
            <ChapterRow key={entry.chapter.id} packId={pack.pack_id} entry={entry} preview={preview} aside={aside?.(entry.chapter.id)} />
          ))}
        </Panel>
      );
    })}
  </Box>
);
