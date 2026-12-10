// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
} from 'react';
import { getLearningDomains, getSubjects } from '../services/api';
import type { ContextRef, Scope } from '../services/scope';
import { loadFailed } from '../services/apiError';
import { connection } from '../services/connection';
import type { LearningDomain, Subject, SubjectContentPack } from '../types/subject';
import type { SubjectCapabilityProfile } from '../types/capabilities';
import { getDomainCapabilities, getSubjectCapabilities, UNASSIGNED_CAPABILITIES } from '../services/capabilities';

/**
 * Which preparation you are working in.
 *
 * A preparation owns its own questions, roadmap, practice history and evidence,
 * and nothing is shared between them -- so "which one" is a question almost every
 * screen needs answered, and answering it per-page meant each page picked its own
 * and they disagreed.
 *
 * The choice is a UI preference, not learner data, so localStorage is the right
 * home for it: losing it costs one click, and it must survive a reload because
 * re-picking your preparation on every refresh is the kind of small friction that
 * makes an app feel broken.
 *
 * Archived preparations are deliberately absent from this list. Archive exists to
 * take something out of the picker; a list that still offered it would make the
 * control do nothing.
 *
 * The context can also be a Domain (Domains spec §5): a learning context of its own,
 * with its own roadmap progress, attempts, Say-it answers and evidence. `selected` and
 * `selectedId` stay the chosen *Track* (null when a Domain is chosen), so every
 * Track-only screen keeps meaning what it meant; a screen that works in either reads
 * `active` and asks the server with `scope`. A deleted Domain is never chosen.
 */

/** "t:6" for a Track, "d:3" for a Domain. */
const STORAGE_KEY = 'prepbench.selectedContext';
/** Before Domains: a bare Track id. Read once, converted, and removed. */
const LEGACY_STORAGE_KEY = 'prepbench.selectedPreparationId';

/** The chosen context, whichever kind: what a screen that works in both needs. */
export interface ActiveContext {
  ref: ContextRef;
  name: string;
  /** 'domain', or the Track's kind. */
  kind: 'domain' | 'skill' | 'certification';
  /** The guides it reads: a Track's effective packs, or the Domain's pins. */
  content_packs: SubjectContentPack[];
  track: Subject | null;
  domain: LearningDomain | null;
}

export interface PreparationContextValue {
  /** Selectable preparations, archived ones excluded. */
  preparations: Subject[];
  /** Selectable Domains: live ones only. */
  domains: LearningDomain[];
  /** The chosen Track. Null when nothing, or a Domain, is chosen. */
  selected: Subject | null;
  /** The chosen Track's id. Null when nothing, or a Domain, is chosen. */
  selectedId: number | null;
  /** Choose a Track by id (or nothing). */
  select: (id: number | null) => void;
  /** The chosen context, Track or Domain (spec §5). */
  context: ContextRef | null;
  /** Choose a Track, a Domain or nothing. */
  selectContext: (ref: ContextRef | null) => void;
  /** The chosen context with what screens show of it. */
  active: ActiveContext | null;
  /** The chosen Domain, when a Domain is chosen. */
  domain: LearningDomain | null;
  /** The scope to ask the server in: the Track's id, the Domain's ref, or null. */
  scope: Scope;
  /** Re-fetch after a create, edit, archive or delete. */
  refresh: () => Promise<void>;
  loading: boolean;
  error: string | null;
  /** Authoritative capability profile for current subject */
  capabilities: SubjectCapabilityProfile;
  /** True when a PreparationProvider supplies this value; false for the bare default.
   *  Lets a screen wait for the provider instead of guessing a preparation while it loads. */
  provided: boolean;
}

const PreparationContext = createContext<PreparationContextValue>({
  preparations: [],
  domains: [],
  selected: null,
  selectedId: null,
  select: () => {},
  context: null,
  selectContext: () => {},
  active: null,
  domain: null,
  scope: null,
  refresh: async () => {},
  loading: true,
  error: null,
  capabilities: UNASSIGNED_CAPABILITIES,
  provided: false,
});

export const usePreparation = () => useContext(PreparationContext);

/** "t:6" or "d:3" as a ContextRef; anything else is no choice. */
function parseStoredContext(raw: string | null): ContextRef | null {
  const m = raw ? /^([td]):(\d+)$/.exec(raw) : null;
  if (!m) return null;
  const id = Number.parseInt(m[2], 10);
  return Number.isFinite(id) ? { kind: m[1] === 't' ? 'track' : 'domain', id } : null;
}

const storedForm = (ref: ContextRef) => `${ref.kind === 'track' ? 't' : 'd'}:${ref.id}`;

/** Reads are wrapped because a private window, cleared site data or a browser
 *  set to block storage all throw on access rather than returning null. The
 *  pre-Domains key is converted once (a bare id was always a Track) and removed. */
function readStoredContext(): ContextRef | null {
  try {
    const stored = parseStoredContext(localStorage.getItem(STORAGE_KEY));
    const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacy !== null) {
      localStorage.removeItem(LEGACY_STORAGE_KEY);
      const id = Number.parseInt(legacy, 10);
      if (!stored && Number.isFinite(id)) {
        const ref: ContextRef = { kind: 'track', id };
        localStorage.setItem(STORAGE_KEY, storedForm(ref));
        return ref;
      }
    }
    return stored;
  } catch {
    return null;
  }
}

function writeStoredContext(ref: ContextRef | null): void {
  try {
    if (ref === null) {
      localStorage.removeItem(STORAGE_KEY);
    } else {
      localStorage.setItem(STORAGE_KEY, storedForm(ref));
    }
  } catch {
    // A preference that cannot be saved is not worth failing a render over.
  }
}

const sameRef = (a: ContextRef | null, b: ContextRef | null) =>
  a === b || (a !== null && b !== null && a.kind === b.kind && a.id === b.id);

export const PreparationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [preparations, setPreparations] = useState<Subject[]>([]);
  const [domains, setDomains] = useState<LearningDomain[]>([]);
  const [context, setContext] = useState<ContextRef | null>(readStoredContext);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Whether the last read failed, kept where the connection listener can see it
  // the moment it happens rather than after the next render.
  const failedRef = useRef(false);

  const load = useCallback(async () => {
    try {
      // The Domains are read beside the preparations, but a failure to read them costs
      // only the Domains: the preparations still load, and a Domain chosen before is
      // kept (not cleared) until they can be read again.
      const [list, domainList] = await Promise.all([
        getSubjects({ includeArchived: false }),
        Promise.resolve().then(() => getLearningDomains(false)).catch(() => null),
      ]);
      // Live Domains only: a deleted one is history, never a context to work in.
      const live = domainList?.filter((d) => !d.deleted_at) ?? null;
      failedRef.current = live === null;
      setPreparations(list);
      if (live !== null) setDomains(live);
      setError(null);

      // Resolve the selection against what actually exists. A stored id can
      // point at a preparation that has since been deleted or archived, and
      // holding on to it would leave every scoped screen filtering by an id the
      // server will never match -- an app that looks empty for no stated reason.
      //
      // What it resolves to when there is no valid choice is *no* choice. It
      // used to be the first preparation in the list, which on every install
      // so far is PSM I: a learner who had picked nothing, or whose pick was
      // deleted, was silently put to work in a certification they may never
      // have meant to open. Unassigned is a state the app shows and asks about;
      // picking for the learner is not.
      setContext((current) => {
        if (current === null) return null;
        if (current.kind === 'domain' && live === null) return current;
        const exists = current.kind === 'track'
          ? list.some((s) => s.id === current.id)
          : (live ?? []).some((d) => d.id === current.id);
        if (exists) return current;
        writeStoredContext(null);
        return null;
      });
    } catch (err) {
      failedRef.current = true;
      setError(loadFailed('Could not load your preparations', err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Nearly every screen is scoped by this list, and none of them can ask for it
  // again. Read while the server was down it would stay empty until a reload, so
  // it is asked for again as soon as the server answers.
  useEffect(() => connection.subscribe((state) => {
    if (state === 'online' && failedRef.current) void load();
  }), [load]);

  const selectContext = useCallback((ref: ContextRef | null) => {
    setContext((current) => (sameRef(current, ref) ? current : ref));
    writeStoredContext(ref);
  }, []);

  const select = useCallback((id: number | null) => {
    selectContext(id === null ? null : { kind: 'track', id });
  }, [selectContext]);

  const selectedId = context?.kind === 'track' ? context.id : null;
  const domainId = context?.kind === 'domain' ? context.id : null;

  const selected = useMemo(() => {
    if (selectedId === null) return null;
    return preparations.find((s) => s.id === selectedId) ?? null;
  }, [preparations, selectedId]);

  const domain = useMemo(() => {
    if (domainId === null) return null;
    return domains.find((d) => d.id === domainId) ?? null;
  }, [domains, domainId]);

  const capabilities = useMemo<SubjectCapabilityProfile>(() => {
    if (domainId !== null) return getDomainCapabilities(domain);
    if (selectedId === null) {
      return UNASSIGNED_CAPABILITIES;
    }
    return getSubjectCapabilities(selected ?? selectedId);
  }, [selected, selectedId, domain, domainId]);

  // One object per chosen context, so a screen can depend on it without refetching on
  // every render: a Track's scope is its id, as every older caller passes it.
  const scope = useMemo<Scope>(() => {
    if (selectedId !== null) return selectedId;
    if (domainId !== null) return { kind: 'domain', id: domainId };
    return null;
  }, [selectedId, domainId]);

  const active = useMemo<ActiveContext | null>(() => {
    if (selected) {
      return {
        ref: { kind: 'track', id: selected.id }, name: selected.name, kind: selected.kind,
        content_packs: selected.content_packs ?? [], track: selected, domain: null,
      };
    }
    if (domain) {
      return {
        ref: { kind: 'domain', id: domain.id }, name: domain.name, kind: 'domain',
        content_packs: domain.content_packs ?? [], track: null, domain,
      };
    }
    return null;
  }, [selected, domain]);

  const value = useMemo<PreparationContextValue>(() => ({
    preparations,
    domains,
    selected,
    selectedId,
    select,
    context,
    selectContext,
    active,
    domain,
    scope,
    refresh: load,
    loading,
    error,
    capabilities,
    provided: true,
  }), [preparations, domains, selected, selectedId, select, context, selectContext, active, domain, scope,
    load, loading, error, capabilities]);

  return (
    <PreparationContext.Provider value={value}>
      {children}
    </PreparationContext.Provider>
  );
};
