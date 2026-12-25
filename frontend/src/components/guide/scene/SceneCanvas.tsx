// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, { useEffect, useImperativeHandle, useRef } from 'react';
import { Box, useTheme } from '@mui/material';
import { ArrowLeftRight, ArrowRight } from 'lucide-react';
import { TOKENS } from '../../../theme/tokens';
import { LAYOUTS, type LegendMark, type SceneLayout } from './layouts';
import type { GuideScene, SceneStep } from './sceneContent';
import type { SceneWorld } from './sceneKit';

export interface SceneHandle {
  rotate: (deg: number) => void;
  zoom: (factor: number) => void;
  camera: (key: string) => void;
}

interface Props {
  ref?: React.Ref<SceneHandle>;
  scene: GuideScene;
  step: SceneStep;
  selected: string | null;
  reduceMotion: boolean;
  onSelect: (id: string | null) => void;
  /** The 3D view can't be drawn: the figure falls back to its flat image. */
  onFail: () => void;
}

/** The 3D view of a figure. Loaded on its own, with Three.js, only when a figure is shown in 3D. */
export const SceneCanvas: React.FC<Props> = ({ ref, scene, step, selected, reduceMotion, onSelect, onFail }) => {
  const { typography } = useTheme();
  const host = useRef<HTMLDivElement>(null);
  const world = useRef<SceneWorld | null>(null);
  const layout = LAYOUTS[scene.layout] as SceneLayout | undefined;
  const size = String(typography.pxToRem(12));
  const family = String(typography.fontFamily);
  // What a new drawing starts from; later changes go through the effects below it.
  const latest = useRef({ step, selected, reduceMotion, size, family, onSelect, onFail });
  latest.current = { step, selected, reduceMotion, size, family, onSelect, onFail };

  useEffect(() => {
    if (!host.current) return undefined;
    const now = latest.current;
    const container = host.current;
    let made: SceneWorld;
    try {
      if (!layout || layout.problem(scene)) throw new Error('no layout can draw this scene');
      made = layout.create(container, scene, { size: now.size, family: now.family }, (id) => latest.current.onSelect(id));
      made.setReduceMotion(now.reduceMotion);
      made.setStep(now.step);
      made.setSelected(now.selected);
    } catch {
      container.replaceChildren();
      now.onFail();
      return undefined;
    }
    world.current = made;
    return () => { made.dispose(); world.current = null; };
  }, [scene, layout]);

  useEffect(() => { world.current?.setLabelFont({ size, family }); }, [size, family]);
  useEffect(() => { world.current?.setReduceMotion(reduceMotion); }, [reduceMotion]);
  useEffect(() => { world.current?.setStep(step); }, [step]);
  useEffect(() => { world.current?.setSelected(selected); }, [selected]);

  useImperativeHandle(ref, () => ({
    rotate: (deg) => world.current?.rotate(deg),
    zoom: (f) => world.current?.zoom(f),
    camera: (k) => world.current?.setCamera(k),
  }), []);

  if (!layout) return null;
  const canvas = (
    <Box
      ref={host}
      tabIndex={0}
      role="application"
      aria-label={`3D view: ${scene.title}. Drag to rotate, arrow keys to move. The steps and the parts list say the same in words.`}
      sx={{
        position: 'relative', width: '100%', aspectRatio: { xs: '1 / 1', sm: '16 / 9' }, bgcolor: layout.background, overflow: 'hidden',
        '&:focus-visible': { outline: '2px solid', outlineColor: layout.accent, outlineOffset: '-2px' },
        '& canvas': { display: 'block' },
      }}
    />
  );
  return scene.illustration ? <Frame words={scene.illustration} layout={layout}>{canvas}</Frame> : canvas;
};

const soft = (colour: string, pct: number) => `color-mix(in srgb, ${colour} ${pct}%, transparent)`;

/** The dark frame of an illustration: title and definition over the picture, legend and glossary below. */
const Frame: React.FC<{ words: NonNullable<GuideScene['illustration']>; layout: SceneLayout; children: React.ReactNode }> = ({ words, layout, children }) => {
  const px = useTheme().typography.pxToRem;
  const dark = TOKENS.dark;
  const card = { border: '1px solid', borderColor: soft(layout.accent, 45), borderRadius: '10px', bgcolor: soft(layout.background, 80), p: 1.5 };
  const small = { fontSize: px(13), lineHeight: 1.45 };
  return (
    <Box sx={{ borderRadius: '10px', overflow: 'hidden', bgcolor: layout.background, color: dark.text, border: '1px solid', borderColor: soft(layout.accent, 30) }}>
      <Box sx={{ position: 'relative', display: 'flex', flexDirection: 'column' }}>
        {children}
        {/* Over the picture on a computer; above it on a phone, where it would hide the controllers. */}
        <Box aria-hidden sx={{ position: { xs: 'static', sm: 'absolute' }, order: -1, p: { xs: '10px 12px 0', sm: 0 }, top: { xs: 10, sm: 16 }, left: { xs: 12, sm: 20 }, pointerEvents: 'none', textShadow: `0 0 10px ${layout.background}` }}>
          <Box sx={{ fontWeight: 800, letterSpacing: '0.05em', lineHeight: 1.1, fontSize: { xs: px(17), sm: px(22), lg: px(26) } }}>
            {words.title[0]}<Box component="span" sx={{ color: layout.accent }}>{words.title[1]}</Box>
          </Box>
          <Box sx={{ color: dark.muted, fontWeight: 600, mt: 0.5, fontSize: { xs: px(11), sm: px(13) } }}>{words.subtitle}</Box>
        </Box>
      </Box>
      <Box sx={{ display: 'grid', gap: 1.5, p: { xs: 1.5, sm: 2 }, gridTemplateColumns: { xs: '1fr', md: 'minmax(220px, 1fr) 3fr' } }}>
        <Box sx={{ ...card, ...small, gridColumn: '1 / -1' }}>{words.definition}</Box>
        <Box sx={card}>
          <Box component="h2" sx={{ m: 0, mb: 1, fontSize: px(15), fontWeight: 800 }}>Legend</Box>
          <Box component="ul" sx={{ m: 0, p: 0, listStyle: 'none', display: 'grid', gap: 0.75 }}>
            {words.legend.map((l) => (
              <Box component="li" key={l.text} sx={{ display: 'flex', alignItems: 'center', gap: 1, ...small }}>
                <Swatch mark={layout.marks[l.mark]} />
                {l.text}
              </Box>
            ))}
          </Box>
        </Box>
        <Box sx={{ ...card, display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: 'repeat(auto-fit, minmax(150px, 1fr))' } }}>
          {words.glossary.map((g) => (
            <Box key={g.term}>
              <Box component="h2" sx={{ m: 0, fontSize: px(15), fontWeight: 800 }}>{g.term}</Box>
              <Box sx={{ mt: 0.5, color: dark.muted, ...small }}>{g.text}</Box>
            </Box>
          ))}
        </Box>
      </Box>
    </Box>
  );
};

const Swatch: React.FC<{ mark?: LegendMark }> = ({ mark }) => {
  if (!mark) return null;
  const box = { width: 30, height: 14, flex: '0 0 30px', borderRadius: '4px' };
  if (mark.kind === 'fill') return <Box aria-hidden sx={{ ...box, bgcolor: mark.colour }} />;
  if (mark.kind === 'outline') return <Box aria-hidden sx={{ ...box, border: '2px solid', borderColor: mark.colour }} />;
  const Icon = mark.kind === 'double' ? ArrowLeftRight : ArrowRight;
  return <Box aria-hidden sx={{ ...box, display: 'grid', placeItems: 'center', color: mark.colour }}><Icon size={22} strokeWidth={2.5} /></Box>;
};
