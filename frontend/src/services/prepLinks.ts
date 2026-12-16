// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { isNavKeySupported, sectionFor } from '../components/common/navigation';
import { getSubjectCapabilities } from './capabilities';
import { routeFor } from './routeContext';
import type { Subject } from '../types/subject';
import type { ContextRef } from './scope';

/**
 * Links that carry the active preparation (navigation design §5.3).
 *
 * Inside a Domain the address names the preparation a page is for (`?prep=<id>`), so a
 * refresh, Back, a copied link or a new tab lands on the same page for the same one. A link
 * that drops it lands on the Domain with no preparation open -- never on another
 * preparation -- so every link from a preparation page goes through `withPrep`.
 */

/** `to` with `prep` set (or removed, given null), keeping its other parameters and its
 *  fragment. `subject` is the old name for the same thing and never stays beside `prep`. */
export function withPrep(to: string, prepId: number | null): string {
  const url = new URL(to, 'http://x');
  url.searchParams.delete('subject');
  if (prepId === null) url.searchParams.delete('prep');
  else url.searchParams.set('prep', String(prepId));
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * A link to `to` for preparation `id`, under `header` (navigation design, Phase 2): it names the
 * preparation, unless that preparation is the standalone header itself, whose addresses never carry
 * `prep`. The resolver then decides: the header's own Domain opens it, another context prompts, an
 * empty header adopts it. `openPreparation` and `usePrepLink(to, id)` both follow this one rule.
 */
export function hrefForPreparation(header: ContextRef | null, to: string, id: number): string {
  return withPrep(to, header?.kind === 'track' && header.id === id ? null : id);
}

/** The pack a `pack` page belongs to: a guide's or scenario's `:packId`, or the lab's own name. */
function packOf(pathname: string, params: Record<string, string>): string | null {
  return params.packId ?? pathname.match(/^\/lab\/([^/]+)/)?.[1] ?? null;
}

/**
 * Where the preparation switcher goes: the same page for `target` only when the route table marks
 * it transferable (`page`, or `pack` with the target holding that pack) and the target has its
 * section; anything else -- a record, a page about one roadmap, a path the table doesn't know --
 * opens its Preparation Home. Only the pathname follows: the old page's parameters (a linked
 * question, a filter) belong to the preparation being left.
 */
export function switchTarget(pathname: string, target: Subject): string {
  const home = withPrep('/', target.id);
  const route = routeFor(pathname);
  if (route === null || route.transfer === null) return home;
  const { key } = sectionFor(pathname);
  if (key !== null && !isNavKeySupported(key, getSubjectCapabilities(target), target, 'track')) return home;
  if (route.transfer === 'pack') {
    const pack = packOf(pathname, route.params);
    if (pack === null || !(target.content_packs ?? []).some((p) => p.pack_id === pack)) return home;
  }
  return withPrep(pathname, target.id);
}
