// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { isNavKeySupported, sectionFor } from '../components/common/navigation';
import { getSubjectCapabilities } from './capabilities';
import type { Subject } from '../types/subject';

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

const RECORD_ROUTES = [/^\/exam-review\/[^/]+/, /^\/exam\/[^/]+/, /^\/interview-practice\/sessions\/[^/]+/];

/** A page about one record (a mock's review, a session): it has no counterpart in another preparation. */
export function isRecordRoute(pathname: string): boolean {
  return RECORD_ROUTES.some((pattern) => pattern.test(pathname));
}

/**
 * Where the preparation switcher goes: the same page for `target` when it has that page, else
 * its Preparation Home. Only the pathname follows -- the old page's parameters (a linked
 * question, a filter) belong to the preparation being left.
 */
export function switchTarget(pathname: string, target: Subject): string {
  const home = withPrep('/', target.id);
  if (pathname === '/' || isRecordRoute(pathname)) return home;
  const { key } = sectionFor(pathname);
  if (key !== null && !isNavKeySupported(key, getSubjectCapabilities(target), target, 'track')) return home;
  return withPrep(pathname, target.id);
}
