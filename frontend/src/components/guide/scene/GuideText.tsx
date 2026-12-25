// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, { useMemo } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Button, Typography } from '@mui/material';
import { Explanation } from '../../common/Explanation';
import { Detail, Note, Panel } from '../../ui/primitives';
import { guidePieces, type GuideScene } from './sceneContent';

/** Where a figure is written in the chapter: its name and a way to its own page, never the figure
 *  itself, which is taller than the text around it. */
const SceneCard: React.FC<{ scene: GuideScene; to: string; onOpen?: () => void }> = ({ scene, to, onOpen }) => (
  <Panel soft sx={{ my: 2 }}>
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, alignItems: 'center', justifyContent: 'space-between' }}>
      <Box>
        <Typography variant="subtitle1" component="p">{scene.title}</Typography>
        <Detail>Interactive figure, {scene.steps.length} steps</Detail>
      </Box>
      <Button variant="contained" component={RouterLink} to={to} onClick={onOpen}>Open the figure</Button>
    </Box>
  </Panel>
);

/** A chapter block's Markdown, with a card where each figure is written. */
export const GuideText: React.FC<{
  md: string;
  figureHref: (sceneId: string) => string;
  /** Called as a figure is opened, so the chapter can keep the reader's place for Back. */
  onOpenFigure?: () => void;
}> = ({ md, figureHref, onOpenFigure }) => {
  const pieces = useMemo(() => guidePieces(md), [md]);
  return (
    <>
      {pieces.map((piece, i) => {
        if ('md' in piece) return <Explanation key={i} text={piece.md} variant="body1" guide />;
        if ('scene' in piece) return <SceneCard key={piece.scene.id} scene={piece.scene} to={figureHref(piece.scene.id)} onOpen={onOpenFigure} />;
        return <Note key={i}>This figure couldn&apos;t be read, so it isn&apos;t shown.</Note>;
      })}
    </>
  );
};
