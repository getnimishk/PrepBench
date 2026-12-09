// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import type { SubjectContentPack } from '../types/subject';

/**
 * The version a preparation reads a guide at, and where that version comes from
 * (Domains spec §6.2, constraint C), in the words every guide, chapter and
 * alignment view uses:
 *  - "from Azure · v2": the Domain's pin, followed;
 *  - "own pin v2 (Domain: v3)": the preparation's own pin, overriding its Domain's;
 *  - "v2 · kept from before Domains": a pin carried over from before Domains;
 *  - "v2": the preparation's own pin, attached since.
 */
export function packSourceLabel(cp: SubjectContentPack): string {
  const v = `v${cp.pack_version}`;
  if (cp.source === 'domain') return `from ${cp.domain_name ?? 'its Domain'} · ${v}`;
  if (cp.domain_version !== null && cp.domain_version !== undefined) return `own pin ${v} (Domain: v${cp.domain_version})`;
  if (cp.origin === 'migrated') return `${v} · kept from before Domains`;
  return v;
}

/** The preview address of a guide at another version: read-only, nothing recorded (decision 20). */
export function guidePreviewPath(packId: string, version: number): string {
  return `/learn/guides/${packId}?preview=${version}`;
}

/** The version asked for by `?preview=`, or null when it isn't a whole version number. */
export function readPreviewVersion(params: URLSearchParams): number | null {
  const raw = params.get('preview');
  if (raw === null || !/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return n >= 1 ? n : null;
}

/** `path` with the preview version carried along, so previous/next stay in the preview. */
export function withPreview(path: string, preview: number | null): string {
  if (preview === null) return path;
  return `${path}${path.includes('?') ? '&' : '?'}preview=${preview}`;
}
