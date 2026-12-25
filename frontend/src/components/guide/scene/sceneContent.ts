// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

/**
 * A guide's interactive figures as written in a chapter: a ```scene fence holding JSON.
 * The backend checks the shape when the pack is built (`backend/app/content/scenes.py`, which
 * this mirrors); here a fence that can't be read is reported, never a blank space.
 */
export interface SceneStep {
  title: string;
  body: string;
  sources: string;
  highlight?: string[];
  camera: string;
  state?: Record<string, unknown>;
}

export interface GuideScene {
  id: string;
  layout: string;
  title: string;
  note?: string | null;
  fallback: { src: string; alt: string };
  sources: string;
  data: Record<string, unknown>;
  captions: Record<string, string>;
  illustration?: {
    title: [string, string];
    subtitle: string;
    definition: string;
    legend: { mark: string; text: string }[];
    glossary: { term: string; text: string }[];
  } | null;
  cameras: { key: string; label: string }[];
  parts: { id: string; name: string; text: string }[];
  steps: SceneStep[];
}

export type GuidePiece = { md: string } | { scene: GuideScene } | { broken: true };

const FENCE = /^```scene[ \t]*\n([\s\S]*?)^```[ \t]*$/gm;

function readScene(json: string): GuideScene | null {
  try {
    const s = JSON.parse(json) as Partial<GuideScene> | null;
    const ok = s && s.id && s.layout && s.title && s.fallback?.src?.startsWith('/assets/') && s.data && s.captions
      && Array.isArray(s.cameras) && Array.isArray(s.parts) && Array.isArray(s.steps) && s.steps.length > 0;
    return ok ? (s as GuideScene) : null;
  } catch {
    return null;
  }
}

/** A block's Markdown cut at its figures, in order. Text with no figure comes back as one piece. */
export function guidePieces(md: string): GuidePiece[] {
  const pieces: GuidePiece[] = [];
  let from = 0;
  for (const m of md.matchAll(FENCE)) {
    const before = md.slice(from, m.index).replace(/^\n+|\n+$/g, '');
    if (before) pieces.push({ md: before });
    const scene = readScene(m[1]);
    pieces.push(scene ? { scene } : { broken: true });
    from = m.index + m[0].length;
  }
  if (from === 0) return [{ md }];
  const after = md.slice(from).replace(/^\n+|\n+$/g, '');
  if (after) pieces.push({ md: after });
  return pieces;
}
