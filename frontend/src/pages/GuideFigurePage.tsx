// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, { useMemo } from 'react';
import { Link as RouterLink, useParams, useSearchParams } from 'react-router-dom';
import { Box, Button } from '@mui/material';
import { ErrorState, LoadingState } from '../components/common/States';
import { SceneFigure } from '../components/guide/scene/SceneFigure';
import { guidePieces } from '../components/guide/scene/sceneContent';
import { Actions, PageHead } from '../components/ui/primitives';
import { usePreparation } from '../context/PreparationContext';
import { usePrepLink } from '../context/usePrepLink';
import { useGuidePack } from '../hooks/useGuidePack';
import { sectionAnchor, splitChapter } from '../services/guideChapter';
import { readPreviewVersion, withPreview } from '../services/packSource';
import { guideChapterPath, readTopicContext } from '../services/topicContext';

/**
 * One interactive figure of a guide chapter, on a page of its own: in the chapter it took more
 * room than the text around it. It reads the version the chapter does, keeps the topic and the
 * preview, and leads back to the section the figure belongs to. Nothing is recorded.
 */
export const GuideFigurePage: React.FC = () => {
  const prepLink = usePrepLink();
  const { packId, chapterId, sceneId } = useParams<{ packId: string; chapterId: string; sceneId: string }>();
  const { active } = usePreparation();
  const [searchParams] = useSearchParams();
  const preview = readPreviewVersion(searchParams);
  const linkedVersion = active?.content_packs?.find((cp) => cp.pack_id === packId)?.pack_version ?? null;
  const { pack, error, retry } = useGuidePack(packId, preview ?? linkedVersion);

  const index = pack?.chapters.findIndex((c) => c.id === chapterId) ?? -1;
  const chapter = index >= 0 ? pack!.chapters[index] : null;
  // Kept while the chapter is the same: a new scene object would build the 3D view again.
  const found = useMemo(() => {
    if (!chapter) return null;
    for (const [i, block] of splitChapter(chapter).body.entries()) {
      for (const piece of guidePieces(block.md ?? '')) {
        if ('scene' in piece && piece.scene.id === sceneId) return { scene: piece.scene, section: i };
      }
    }
    return null;
  }, [chapter, sceneId]);

  if (error !== null) {
    return (
      <Box>
        <PageHead eyebrow="Study Library" title="Figure" />
        <ErrorState what="Could not load this figure." saved="nothing_to_save" detail={error} onRetry={retry} />
      </Box>
    );
  }
  if (!pack) {
    return (
      <Box>
        <PageHead eyebrow="Study Library" title="Figure" />
        <LoadingState label="Loading this figure…" />
      </Box>
    );
  }

  const chapterPath = chapter
    ? withPreview(guideChapterPath(pack.pack_id, chapter.id, readTopicContext(searchParams)), preview)
    : withPreview(`/learn/guides/${pack.pack_id}`, preview);
  const back = prepLink(found ? `${chapterPath}#${sectionAnchor(found.section)}` : chapterPath);
  const backLabel = chapter ? `Back to chapter ${index + 1}` : `Back to ${pack.title}`;

  if (!found) {
    return (
      <Box>
        <PageHead eyebrow="Study Library" title="Figure not found" />
        <Actions><Button variant="outlined" component={RouterLink} to={back}>{backLabel}</Button></Actions>
      </Box>
    );
  }
  return (
    <Box>
      <PageHead
        eyebrow={`${pack.title} · Chapter ${index + 1}, ${chapter!.title}`}
        title={found.scene.title}
        actions={<Button variant="outlined" component={RouterLink} to={back}>{backLabel}</Button>}
      />
      <SceneFigure key={found.scene.id} scene={found.scene} />
    </Box>
  );
};
