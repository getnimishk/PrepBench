// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

/**
 * Domain Home's loader (Domain navigation Phase 3, plan §4, Task 7): it composes the
 * reads that already exist into a `DomainHomeInput` for `buildDomainHome`. Every part
 * fills in on its own: a read is `undefined` while loading and `'failed'` when it
 * failed, so one failure marks only its own part unknown.
 *
 * Only the active preparations are read. Archived ones are passed through by name and
 * never read (D3). A change of Domain or members starts a new load, and an answer
 * that arrives for an earlier one is dropped (CLAUDE.md check 5).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  getChapterReads, getContentPack, getContentPacks, getEvidence, getInterviewQuestions, getLearningAttempts,
  getMockHistory, getReviewCounts, getRoadmap, getScopedRoadmaps, getSittings, getUnfinishedSessions,
} from '../services/api';
import type { ContextRef } from '../services/scope';
import type {
  ContextReads, DomainHomeInput, KnownPreparation, MemberReads, Read,
} from '../services/domainHome/types';
import type { ContentPackDetail, ContentPackSummary } from '../types/contentPack';
import type { WireLearningAttempt } from '../types/learning';
import type { RoadmapDetail, RoadmapSummary } from '../types/roadmap';
import type { LearningDomain, Subject, SubjectContentPack } from '../types/subject';

interface Loaded {
  key: string;
  reads: Record<number, MemberReads>;
  domainReads: ContextReads;
  packDetails: Record<string, Read<ContentPackDetail>>;
  catalogue: Read<ContentPackSummary[]>;
}

const empty = (key: string, members: Subject[]): Loaded => ({
  key,
  reads: Object.fromEntries(members.map((m) => [m.id, {}])),
  domainReads: {},
  packDetails: {},
  catalogue: undefined,
});

const ownPins = (m: Subject) => (m.content_packs ?? []).filter((p) => (p.source ?? 'own') === 'own');
const pinKey = (p: SubjectContentPack) => `${p.pack_id}@${p.pack_version}`;
const CHECK = /^([^/]+)\/[^/]+\/check\/\d+$/;
const VERSION = /pack_version=(\d+)/;

/** The `pack@version`s this context has scenario work in, among the versions it reads. */
function scenarioPacks(attempts: WireLearningAttempt[], pins: SubjectContentPack[]): string[] {
  const inEffect = new Set(pins.map(pinKey));
  const found = new Set<string>();
  for (const a of attempts) {
    const check = CHECK.exec(a.challenge_id);
    const version = VERSION.exec(a.scenario_fingerprint ?? '');
    if (check && version && inEffect.has(`${check[1]}@${version[1]}`)) found.add(`${check[1]}@${version[1]}`);
  }
  return [...found];
}

export function useDomainHomeData(
  domain: LearningDomain,
  members: Subject[],
  archived: Subject[],
  preparations: KnownPreparation[],
): { input: DomainHomeInput; reload: () => void } {
  const [attempt, setAttempt] = useState(0);
  // What a load depends on: the Domain, its active members, and the guides each pins.
  const key = JSON.stringify([
    domain.id, (domain.content_packs ?? []).map(pinKey),
    members.map((m) => [m.id, m.kind, (m.content_packs ?? []).map((p) => `${pinKey(p)}:${p.source ?? 'own'}`)]),
  ]);
  const [loaded, setLoaded] = useState<Loaded>(() => empty(key, members));

  useEffect(() => {
    let live = true;
    setLoaded(empty(key, members));
    const update = (f: (s: Loaded) => Loaded) => { if (live) setLoaded((s) => (s.key === key ? f(s) : s)); };
    const settle = <T,>(p: Promise<T>, apply: (v: Read<T>) => void): Promise<Read<T>> => p.then(
      (v) => { apply(v); return v; },
      () => { apply('failed'); return 'failed' as const; },
    );
    const setMember = (id: number, f: (r: MemberReads) => MemberReads) =>
      update((s) => ({ ...s, reads: { ...s.reads, [id]: f(s.reads[id] ?? {}) } }));
    const setDomain = (f: (r: ContextReads) => ContextReads) => update((s) => ({ ...s, domainReads: f(s.domainReads) }));

    /** The reads every context has: roadmaps (and each active one's detail), evidence, attempts, Say-it, chapter marks. */
    const contextReads = (
      scope: number | ContextRef, set: (f: (r: ContextReads) => ContextReads) => void, pins: SubjectContentPack[],
      attempts: Promise<WireLearningAttempt[]>, sayIt: Parameters<typeof getInterviewQuestions>[0],
    ) => {
      void settle(getScopedRoadmaps(scope), (roadmaps) => {
        set((r) => ({ ...r, roadmaps, details: {} }));
        if (roadmaps === undefined || roadmaps === 'failed') return;
        for (const rm of roadmaps.filter((x: RoadmapSummary) => x.status_here === 'active')) {
          void settle(getRoadmap(rm.id, scope), (detail: Read<RoadmapDetail>) =>
            set((r) => ({ ...r, details: { ...r.details, [rm.id]: detail } })));
        }
      });
      void settle(getEvidence(scope), (evidence) => set((r) => ({ ...r, evidence })));
      void settle(attempts, (a) => {
        set((r) => ({ ...r, attempts: a }));
        if (a === undefined || a === 'failed') return;
        for (const packKey of scenarioPacks(a, pins)) {
          const [pack, version] = packKey.split('@');
          update((s) => (packKey in s.packDetails ? s : { ...s, packDetails: { ...s.packDetails, [packKey]: undefined } }));
          void settle(getContentPack(pack, Number(version)), (detail) =>
            update((s) => ({ ...s, packDetails: { ...s.packDetails, [packKey]: detail } })));
        }
      });
      void settle(getInterviewQuestions(sayIt).then((page) => page.items), (q) => set((r) => ({ ...r, sayIt: q })));
    };

    for (const m of members) {
      const set = (f: (r: ContextReads) => ContextReads) => setMember(m.id, f);
      contextReads(m.id, set, m.content_packs ?? [], getLearningAttempts({ subject_id: m.id }),
        { subject_id: m.id, limit: 500 });
      void settle(getUnfinishedSessions(m.id), (unfinished) => setMember(m.id, (r) => ({ ...r, unfinished })));
      if (m.kind === 'certification') {
        void settle(getReviewCounts(m.id), (reviewCounts) => setMember(m.id, (r) => ({ ...r, reviewCounts })));
        void settle(getMockHistory(m.id), (mocks) => setMember(m.id, (r) => ({ ...r, mocks })));
        void settle(getSittings(m.id), (sittings) => setMember(m.id, (r) => ({ ...r, sittings })));
      }
    }
    const ref: ContextRef = { kind: 'domain', id: domain.id };
    contextReads(ref, setDomain, domain.content_packs ?? [], getLearningAttempts({ learning_domain_id: domain.id }),
      { learning_domain_id: domain.id, limit: 500 });

    // Chapter marks for each guide in effect: the Domain's pins (its own marks), then skills' own pins.
    const marks = (scope: number | ContextRef, pin: SubjectContentPack, set: (f: (r: ContextReads) => ContextReads) => void) => {
      const k = pinKey(pin);
      void settle(getChapterReads(scope, pin.pack_id, pin.pack_version), (v) =>
        set((r) => ({ ...r, chapterReads: { ...r.chapterReads, [k]: v } })));
    };
    for (const pin of domain.content_packs ?? []) marks(ref, pin, setDomain);
    for (const m of members.filter((x) => x.kind === 'skill')) {
      for (const pin of ownPins(m)) marks(m.id, pin, (f) => setMember(m.id, f));
    }
    void settle(getContentPacks(), (catalogue) => update((s) => ({ ...s, catalogue })));
    return () => { live = false; };
    // `key` names everything the load reads from `domain` and `members`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  const current = loaded.key === key ? loaded : empty(key, members);
  const input = useMemo<DomainHomeInput>(() => ({
    domain,
    members,
    archivedMembers: archived.map((a) => ({ id: a.id, name: a.name })),
    reads: current.reads,
    domainReads: current.domainReads,
    preparations,
    packDetails: current.packDetails,
    catalogue: current.catalogue,
  }), [domain, members, archived, current, preparations]);
  return { input, reload };
}
