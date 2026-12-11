// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { describe, expect, it } from 'vitest';
import type { ContextRef } from '../services/scope';
import type { LearningDomain, Subject } from '../types/subject';
import {
  homeContext, parsePrepParam, resolvePreparation, type ResolveInput, type Resolution,
} from './resolvePreparation';

const prep = (id: number, kind: 'certification' | 'skill', domainId: number | null) =>
  ({ id, name: `Prep ${id}`, kind, learning_domain_id: domainId, is_archived: false }) as unknown as Subject;
const A = prep(7, 'certification', 2);
const P = prep(8, 'certification', 2);
const K = prep(4, 'certification', 3);
const S = prep(5, 'skill', null);
const domain = (id: number, name: string) => ({ id, name, tracks: [] }) as unknown as LearningDomain;
const D2 = domain(2, 'Databricks');
const D3 = domain(3, 'Apache Kafka');
const t = (id: number): ContextRef => ({ kind: 'track', id });
const d = (id: number): ContextRef => ({ kind: 'domain', id });

const resolve = (over: Partial<ResolveInput>): Resolution => resolvePreparation({
  stored: null, cleared: false, prepParam: null, preparations: [A, P, K, S], domains: [D2, D3], loaded: true,
  unmatchedSubject: false, ...over,
});
const result = (header: ContextRef | null, activeId: number | null, prepState: Resolution['prepState'],
  elsewhere: Resolution['elsewhere'] = null): Resolution => ({ header, activeId, prepState, elsewhere });

describe('resolvePreparation: the header first, then the address against it (spec §5.2)', () => {
  it('is nothing with nothing stored and no address', () => {
    expect(resolve({})).toEqual(result(null, null, 'none'));
  });
  it('keeps a stored standalone preparation active', () => {
    expect(resolve({ stored: t(5) })).toEqual(result(t(5), 5, 'ok'));
  });
  it('follows a stored preparation that joined a Domain into that Domain, with none open', () => {
    expect(resolve({ stored: t(7) })).toEqual(result(d(2), null, 'none'));
  });
  it('follows a stored preparation into its Domain and keeps it active when the address names it', () => {
    expect(resolve({ stored: t(7), prepParam: 7 })).toEqual(result(d(2), 7, 'ok'));
  });
  it('opens the address\'s preparation inside the header Domain', () => {
    expect(resolve({ stored: d(2), prepParam: 7 })).toEqual(result(d(2), 7, 'ok'));
  });
  it('is elsewhere for a preparation in another Domain, and keeps the header', () => {
    expect(resolve({ stored: d(2), prepParam: 4 })).toEqual(result(d(2), null, 'elsewhere', { prep: K, home: d(3) }));
  });
  // Review finding I1: a header the learner cleared ("All contexts at a glance") is a choice, so
  // Back to an address naming a preparation asks; only a profile where nothing was ever chosen
  // adopts the address.
  it('asks before opening an address\'s preparation on a header the learner cleared', () => {
    expect(resolve({ stored: null, cleared: true, prepParam: 7 }))
      .toEqual(result(null, null, 'elsewhere', { prep: A, home: d(2) }));
  });
  it('adopts the address\'s preparation where nothing was ever chosen', () => {
    expect(resolve({ stored: null, cleared: false, prepParam: 7 })).toEqual(result(d(2), 7, 'ok'));
  });
  it('is elsewhere for a standalone preparation while a Domain is the header', () => {
    expect(resolve({ stored: d(2), prepParam: 5 })).toEqual(result(d(2), null, 'elsewhere', { prep: S, home: t(5) }));
  });
  it('is elsewhere for a Domain preparation while a standalone one is the header', () => {
    expect(resolve({ stored: t(5), prepParam: 7 })).toEqual(result(t(5), null, 'elsewhere', { prep: A, home: d(2) }));
  });
  it('adopts the address\'s preparation\'s Domain on a fresh profile', () => {
    expect(resolve({ prepParam: 7 })).toEqual(result(d(2), 7, 'ok'));
  });
  it('adopts a standalone preparation from the address on a fresh profile', () => {
    expect(resolve({ prepParam: 5 })).toEqual(result(t(5), 5, 'ok'));
  });
  it('is unknown for a preparation that does not exist, and keeps the header', () => {
    expect(resolve({ stored: d(2), prepParam: 999 })).toEqual(result(d(2), null, 'unknown'));
  });
  it('is nothing when the stored Domain was deleted', () => {
    expect(resolve({ stored: d(9) })).toEqual(result(null, null, 'none'));
  });
  it('is nothing when the stored preparation was deleted or archived', () => {
    expect(resolve({ stored: t(99) })).toEqual(result(null, null, 'none'));
  });
  it('keeps the stored Domain and resolves its preparation while the Domains cannot be read', () => {
    expect(resolve({ stored: d(2), prepParam: 7, domains: null })).toEqual(result(d(2), 7, 'ok'));
  });
  it('while the lists load, names no preparation and nothing as unknown', () => {
    expect(resolve({ stored: t(5), prepParam: 7, preparations: [], domains: null, loaded: false }))
      .toEqual(result(t(5), null, 'resolving'));
    expect(resolve({ stored: d(2), prepParam: 999, loaded: false })).toEqual(result(d(2), null, 'resolving'));
  });
  it('a slug no preparation has is unknown once loaded', () => {
    const r = resolve({ stored: d(2), unmatchedSubject: true });
    expect(r.prepState).toBe('unknown');
    expect(r.activeId).toBeNull();
    expect(r.header).toEqual(d(2));
  });
  it('a slug no preparation has is still resolving while the lists load', () => {
    expect(resolve({ stored: d(2), unmatchedSubject: true, loaded: false }).prepState).toBe('resolving');
  });
  it('treats a preparation whose Domain is not live as standalone', () => {
    expect(resolve({ stored: t(7), domains: [D3] })).toEqual(result(t(7), 7, 'ok'));
  });
});

describe('parsePrepParam', () => {
  it('reads a positive whole number', () => {
    expect(parsePrepParam('7')).toBe(7);
  });
  it.each([null, '', '0', '-3', '7abc', '1.5'])('treats %j as no preparation', (raw) => {
    expect(parsePrepParam(raw)).toBeNull();
  });
});

describe('homeContext', () => {
  it('is the preparation\'s Domain when it is live', () => {
    expect(homeContext(A, [D2])).toEqual(d(2));
  });
  it('is the preparation\'s Domain while the Domains cannot be read', () => {
    expect(homeContext(A, null)).toEqual(d(2));
  });
  it('is the preparation itself when its Domain is not live', () => {
    expect(homeContext(A, [D3])).toEqual(t(7));
  });
  it('is a standalone preparation itself', () => {
    expect(homeContext(S, [D2])).toEqual(t(5));
  });
});
