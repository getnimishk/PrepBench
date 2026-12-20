// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import type { ContextRef } from '../services/scope';
import type { LearningDomain, Subject } from '../types/subject';

/**
 * Which preparation is active, from the header and the address (navigation design §5.2).
 *
 * Three things used to be one variable -- where the learner is working (the header), which
 * page they are on and which preparation their work is recorded under -- and this keeps them
 * apart. The header is resolved first, by the fallback table: a stored choice that no longer
 * exists is nothing, never a guess, and a stored preparation that has since joined a Domain
 * is followed there, since it is the same preparation. Then the address's `prep` is resolved
 * against that header. It never changes the header except in two cases the design names:
 * following that preparation, and adopting an explicit address when the header is empty (a
 * copied link on a fresh profile). A preparation that belongs elsewhere is said, not opened.
 *
 * Pure, so every rule is a test; the provider calls it.
 */

/** resolving: the lists aren't read yet, so nothing is named -- no preparation, and nothing
 *  as unknown. none: no active preparation, and nothing wrong. elsewhere: the address names a
 *  preparation outside the header. unknown: the address names one that doesn't exist. */
export type PrepState = 'resolving' | 'none' | 'ok' | 'unknown' | 'elsewhere';

export interface ResolveInput {
  /** The stored header (`prepbench.selectedContext`). */
  stored: ContextRef | null;
  /** The learner cleared the header ("All contexts at a glance"): a choice, unlike never having chosen. */
  cleared: boolean;
  /** Already parsed: `?prep`, or `?subject` on a compatibility path. */
  prepParam: number | null;
  /** Live, unarchived preparations. */
  preparations: Subject[];
  /** Live Domains; null when they could not be read. */
  domains: LearningDomain[] | null;
  /** The provider's first successful read has finished (a later refresh keeps it true). */
  loaded: boolean;
  /** The address's `?subject=` is a slug no live preparation has. */
  unmatchedSubject: boolean;
}

export interface Resolution {
  /** The header after the fallback table and any adoption. */
  header: ContextRef | null;
  /** The active preparation. */
  activeId: number | null;
  prepState: PrepState;
  /** The preparation the address names and its home, only when prepState is 'elsewhere'. */
  elsewhere: { prep: Subject; home: ContextRef } | null;
}

/** A positive whole number, or nothing: `7abc`, `1.5`, `0` and `-3` name no preparation. */
export function parsePrepParam(raw: string | null): number | null {
  if (raw === null || !/^\d+$/.test(raw)) return null;
  const id = Number.parseInt(raw, 10);
  return id > 0 ? id : null;
}

/** Where a preparation is worked on: its Domain while that is live (or the Domains are
 *  unread, as the header keeps a Domain then), else the preparation itself. */
export function homeContext(prep: Subject, domains: LearningDomain[] | null): ContextRef {
  const domainId = prep.learning_domain_id;
  if (domainId != null && (domains === null || domains.some((d) => d.id === domainId))) {
    return { kind: 'domain', id: domainId };
  }
  return { kind: 'track', id: prep.id };
}

export interface HeaderEntry {
  ref: ContextRef;
  name: string;
}

/**
 * Where the learner can work: every live Domain, then every preparation that stands alone. A
 * preparation inside a Domain is reached through its Domain, never chosen alone (navigation
 * design, decision 1). With the Domains unread, a preparation that names one is still in it.
 */
export function headerEntries(preparations: Subject[], domains: LearningDomain[] | null): HeaderEntry[] {
  return [
    ...(domains ?? []).map((d) => ({ ref: { kind: 'domain', id: d.id } as ContextRef, name: d.name })),
    ...preparations.filter((p) => homeContext(p, domains).kind === 'track')
      .map((p) => ({ ref: { kind: 'track', id: p.id } as ContextRef, name: p.name })),
  ];
}

const same = (a: ContextRef | null, b: ContextRef | null) =>
  a === b || (a !== null && b !== null && a.kind === b.kind && a.id === b.id);

function resolveHeader(stored: ContextRef | null, input: ResolveInput): ContextRef | null {
  if (stored === null) return null;
  if (stored.kind === 'track') {
    const prep = input.preparations.find((p) => p.id === stored.id);
    return prep ? homeContext(prep, input.domains) : null;
  }
  if (input.domains === null) return stored;
  return input.domains.some((d) => d.id === stored.id) ? stored : null;
}

export function resolvePreparation(input: ResolveInput): Resolution {
  const { stored, prepParam } = input;

  // Nothing to check against yet: name nothing. Never another preparation's profile from a
  // bare id, and never "unknown", or a link would flash "no longer exists" while loading.
  if (!input.loaded) {
    return { header: stored, activeId: null, prepState: 'resolving', elsewhere: null };
  }

  const header = resolveHeader(stored, input);

  // An old link naming a preparation by a slug nothing has: said, never guessed.
  if (input.unmatchedSubject && prepParam === null) {
    return { header, activeId: null, prepState: 'unknown', elsewhere: null };
  }

  if (prepParam !== null) {
    const prep = input.preparations.find((p) => p.id === prepParam);
    if (!prep) return { header, activeId: null, prepState: 'unknown', elsewhere: null };
    const home = homeContext(prep, input.domains);
    // An empty header adopts the address only where nothing was ever chosen (a fresh profile, a
    // copied link); a header the learner cleared is a choice, so Back to an old address asks.
    if ((header === null && !input.cleared) || same(home, header)) {
      return { header: home, activeId: prep.id, prepState: 'ok', elsewhere: null };
    }
    return { header, activeId: null, prepState: 'elsewhere', elsewhere: { prep, home } };
  }

  if (header?.kind === 'track') return { header, activeId: header.id, prepState: 'ok', elsewhere: null };
  return { header, activeId: null, prepState: 'none', elsewhere: null };
}
