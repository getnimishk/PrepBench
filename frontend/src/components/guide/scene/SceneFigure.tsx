// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, { useEffect, useRef, useState } from 'react';
import { Box, Button, IconButton, Tooltip, Typography, useMediaQuery } from '@mui/material';
import { ChevronLeft, ChevronRight, RotateCcw, RotateCw, ZoomIn, ZoomOut } from 'lucide-react';
import { usePreferences } from '../../../hooks/usePreferences';
import { Explanation } from '../../common/Explanation';
import { Detail, Eyebrow, Note, Panel } from '../../ui/primitives';
import type { GuideScene } from './sceneContent';
import type { SceneHandle } from './SceneCanvas';

type Canvas = typeof import('./SceneCanvas')['SceneCanvas'];

let webgl: boolean | null = null;
/** Whether this browser can draw 3D. Asked once: each ask opens a drawing context. */
function canDraw3d(): boolean {
  if (webgl === null) {
    try {
      const gl = document.createElement('canvas').getContext('webgl2');
      webgl = gl !== null;
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      webgl = false;
    }
  }
  return webgl;
}

/**
 * One interactive figure of a guide: a 3D view with its flat image one button away, a walkthrough,
 * and the same content as text. It has a page of its own (`GuideFigurePage`), which shows its title. On a computer it opens in 3D; on a phone, or where 3D can't be
 * drawn, on the flat image. The walkthrough and the parts list work either way. Nothing is stored.
 */
export const SceneFigure: React.FC<{ scene: GuideScene }> = ({ scene }) => {
  const phone = useMediaQuery('(max-width:599px)', { noSsr: true });
  const { reduceMotion } = usePreferences();
  const systemReduces = useMediaQuery('(prefers-reduced-motion: reduce)', { noSsr: true });
  const [picked, setPicked] = useState<'3d' | 'flat' | null>(null);
  const [failed, setFailed] = useState(false);
  const [Canvas, setCanvas] = useState<Canvas | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const view = useRef<SceneHandle>(null);

  const possible = canDraw3d() && !failed;
  const in3d = possible && (picked ?? (phone ? 'flat' : '3d')) === '3d';

  useEffect(() => {
    if (!in3d || Canvas) return undefined;
    let cancelled = false;
    import('./SceneCanvas')
      .then((m) => { if (!cancelled) setCanvas(() => m.SceneCanvas); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [in3d, Canvas]);

  const step = scene.steps[stepIndex];
  const part = scene.parts.find((p) => p.id === selected) ?? null;
  const last = stepIndex === scene.steps.length - 1;
  const summary = { cursor: 'pointer', fontWeight: 600 };

  return (
    <Box component="section" aria-label={scene.title}>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center', justifyContent: 'flex-end', mb: 1 }}>
        {possible && (
          <Box role="group" aria-label="Figure view" sx={{ display: 'flex', gap: 0.5 }}>
            <Button size="small" variant={in3d ? 'contained' : 'outlined'} aria-pressed={in3d} onClick={() => setPicked('3d')}>View in 3D</Button>
            <Button size="small" variant={in3d ? 'outlined' : 'contained'} aria-pressed={!in3d} onClick={() => setPicked('flat')}>Flat figure</Button>
          </Box>
        )}
      </Box>
      {!possible && <Detail sx={{ mb: 1 }}>The 3D view can&apos;t be shown in this browser, so here is the flat figure.</Detail>}

      {/* On a wide screen the steps stand beside the picture, so both are in view without scrolling. */}
      <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 1fr) 290px' }, alignItems: 'start' }}>
      <Box>
      {in3d ? (
        <>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, alignItems: 'center', mb: 1 }}>
            <Box role="group" aria-label="Camera" sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, flex: 1 }}>
              {scene.cameras.map((c) => (
                <Button key={c.key} size="small" variant="outlined" onClick={() => view.current?.camera(c.key)}>{c.label}</Button>
              ))}
            </Box>
            <Tool label="Rotate left" onClick={() => view.current?.rotate(-30)}><RotateCcw size={18} /></Tool>
            <Tool label="Rotate right" onClick={() => view.current?.rotate(30)}><RotateCw size={18} /></Tool>
            <Tool label="Zoom in" onClick={() => view.current?.zoom(0.8)}><ZoomIn size={18} /></Tool>
            <Tool label="Zoom out" onClick={() => view.current?.zoom(1.25)}><ZoomOut size={18} /></Tool>
          </Box>
          {Canvas ? (
            <Canvas
              ref={view}
              scene={scene}
              step={step}
              selected={selected}
              reduceMotion={reduceMotion === 'always' || systemReduces}
              onSelect={setSelected}
              onFail={() => setFailed(true)}
            />
          ) : (
            <Box role="status" sx={{ aspectRatio: { xs: '1 / 1', sm: '16 / 9' }, display: 'grid', placeItems: 'center', bgcolor: 'pb.surface2', borderRadius: '10px' }}>
              Loading the 3D view…
            </Box>
          )}
        </>
      ) : (
        <Explanation text={`![${scene.fallback.alt}](${scene.fallback.src})`} guide />
      )}
      </Box>

      <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', md: '3fr 2fr', lg: '1fr' } }}>
        <Panel soft>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
            <Eyebrow>Step {stepIndex + 1} of {scene.steps.length}</Eyebrow>
            <Box sx={{ display: 'flex', gap: 1 }}>
              <Button size="small" variant="outlined" startIcon={<ChevronLeft size={16} />} disabled={stepIndex === 0} onClick={() => setStepIndex(stepIndex - 1)}>Back</Button>
              <Button size="small" variant="contained" endIcon={last ? undefined : <ChevronRight size={16} />} onClick={() => setStepIndex(last ? 0 : stepIndex + 1)}>
                {last ? 'Start again' : 'Next'}
              </Button>
            </Box>
          </Box>
          <Box aria-live="polite">
            <Typography variant="subtitle1" component="h2" sx={{ mb: 0.5 }}>{step.title}</Typography>
            <Typography variant="body2">{step.body}</Typography>
          </Box>
          <Detail sx={{ mt: 1 }}>Source: notes {step.sources}</Detail>
        </Panel>
        <Panel soft>
          <Eyebrow>Selected part</Eyebrow>
          <Box aria-live="polite" sx={{ mt: 1 }}>
            {part && <Typography variant="subtitle1" component="h2" sx={{ mb: 0.5 }}>{part.name}</Typography>}
            <Typography variant="body2">
              {part ? part.text : in3d ? 'Click something in the picture, or pick it from the parts list below.' : 'Pick something from the parts list below.'}
            </Typography>
          </Box>
        </Panel>
      </Box>
      </Box>

      <Box component="details" sx={{ mt: 1.5 }}>
        <Typography component="summary" variant="body2" sx={summary}>Parts list</Typography>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1 }}>
          {scene.parts.map((p) => (
            <Button key={p.id} size="small" variant={selected === p.id ? 'contained' : 'outlined'} aria-pressed={selected === p.id} onClick={() => setSelected(p.id)}>{p.name}</Button>
          ))}
        </Box>
      </Box>
      <Box component="details" sx={{ mt: 1 }}>
        <Typography component="summary" variant="body2" sx={summary}>Read the figure as text</Typography>
        <Box component="ol" sx={{ mt: 1, mb: 0, pl: 2.5 }}>
          {scene.steps.map((s) => (
            <li key={s.title}><Typography variant="body2" component="span"><strong>{s.title}.</strong> {s.body}</Typography></li>
          ))}
        </Box>
        {scene.illustration && (
          <Box component="ul" sx={{ mt: 1, mb: 0, pl: 2.5 }}>
            {scene.illustration.glossary.map((g) => (
              <li key={g.term}><Typography variant="body2" component="span"><strong>{g.term}:</strong> {g.text}</Typography></li>
            ))}
          </Box>
        )}
      </Box>
      {scene.note && <Note sx={{ mt: 1.5 }}>{scene.note}</Note>}
    </Box>
  );
};

const Tool: React.FC<{ label: string; onClick: () => void; children: React.ReactNode }> = ({ label, onClick, children }) => (
  <Tooltip title={label}><IconButton size="small" aria-label={label} onClick={onClick}>{children}</IconButton></Tooltip>
);
