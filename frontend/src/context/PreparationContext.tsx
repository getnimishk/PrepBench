// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
} from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { getLearningDomains, getSubjects } from '../services/api';
import { hrefForPreparation, withPrep } from '../services/prepLinks';
import { parsePrepParam, resolvePreparation, type PrepState } from './resolvePreparation';
import type { ContextRef, Scope } from '../services/scope';
import { loadFailed } from '../services/apiError';
import { connection } from '../services/connection';
import type { LearningDomain, Subject, SubjectContentPack } from '../types/subject';
import type { SubjectCapabilityProfile } from '../types/capabilities';
import {
  getDomainCapabilities, getSubjectCapabilities, RESOLVING_CAPABILITIES, UNASSIGNED_CAPABILITIES,
} from '../services/capabilities';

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
 *
 * Navigation design §5.1-5.2: the header (the stored choice, a Domain or a standalone
 * preparation) and the address (`?prep=<id>`) are resolved together by `resolvePreparation`.
 * `selected` / `selectedId` are the *active preparation*: the header's standalone one, or the
 * address's inside the header Domain. `domain` stays the header Domain while one of its
 * preparations is open, so a page knows both where the learner works and what the page is for.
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
  /** Whether the Domains were read. Unread, a preparation naming one is still in it: pass
   *  `domainsRead ? domains : null` to `headerEntries`, as the resolver does. */
  domainsRead: boolean;
  /** The chosen Track. Null when nothing, or a Domain, is chosen. */
  selected: Subject | null;
  /** The chosen Track's id. Null when nothing, or a Domain, is chosen. */
  selectedId: number | null;
  /** The chosen context, Track or Domain (spec §5). */
  context: ContextRef | null;
  /** The header picker's choice: a Domain, a standalone preparation or nothing. Opens its Home. */
  selectContext: (ref: ContextRef | null) => void;
  /** A preparation just created becomes the header; the creating page navigates. */
  selectCreatedPreparation: (id: number) => void;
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
  /** How the address's preparation resolved against the header (navigation design §5.2). */
  prepState: PrepState;
  /**
   * The preparation and its Domain when prepState is 'elsewhere', for the prompt. `inDomain` says
   * whether it belongs to a Domain at all: `domain` is null for one that does while the Domains
   * can't be read.
   */
  elsewhere: { prep: Subject; domain: LearningDomain | null; inDomain: boolean } | null;
  /** The address's preparation when it is archived (prepState 'unknown'): it exists, and can be restored. */
  archivedPrep: Subject | null;
  /** The one way to open a preparation: navigates to withPrep(path, id). Never changes the header. */
  openPreparation: (id: number, path?: string) => void;
  /** The 'elsewhere' prompt's button: the header becomes the address's preparation's home; the address is kept. */
  confirmElsewhere: () => void;
}

const PreparationContext = createContext<PreparationContextValue>({
  preparations: [],
  domains: [],
  domainsRead: false,
  selected: null,
  selectedId: null,
  context: null,
  selectContext: () => {},
  selectCreatedPreparation: () => {},
  active: null,
  domain: null,
  scope: null,
  refresh: async () => {},
  loading: true,
  error: null,
  capabilities: UNASSIGNED_CAPABILITIES,
  provided: false,
  prepState: 'none',
  elsewhere: null,
  archivedPrep: null,
  openPreparation: () => {},
  confirmElsewhere: () => {},
});

export const usePreparation = () => useContext(PreparationContext);

/** The hubs' old links named a preparation by its slug as well as by its id (§5.5). */
const SLUG_PATHS = ['/certification', '/interview'];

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

/** The stored form of a header the learner cleared ("All contexts at a glance"), as opposed to
 *  never having chosen one: the resolver adopts an address's preparation only in the second case. */
const CLEARED = 'none';

function readStoredCleared(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === CLEARED;
  } catch {
    return false;
  }
}

function writeStoredContext(ref: ContextRef | null, cleared = false): void {
  try {
    if (ref === null && cleared) {
      localStorage.setItem(STORAGE_KEY, CLEARED);
    } else if (ref === null) {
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
  // Archived preparations: never selectable, read only so an address naming one can say so.
  const [archived, setArchived] = useState<Subject[]>([]);
  const [domains, setDomains] = useState<LearningDomain[]>([]);
  // Whether the last read of the Domains succeeded: while it hasn't, a stored Domain is kept.
  const [domainsRead, setDomainsRead] = useState(false);
  // The stored header, as last written. The resolver validates it on every render.
  const [stored, setStored] = useState<ContextRef | null>(readStoredContext);
  const [cleared, setCleared] = useState<boolean>(readStoredCleared);
  const [loading, setLoading] = useState(true);
  // Whether the preparations have been read. A failed read is not an empty list: until one
  // succeeds, nothing stored is forgotten and no address is called unknown.
  const [listRead, setListRead] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Whether the last read failed, kept where the connection listener can see it
  // the moment it happens rather than after the next render.
  const failedRef = useRef(false);
  const location = useLocation();
  const navigate = useNavigate();

  const load = useCallback(async () => {
    try {
      // The Domains are read beside the preparations, but a failure to read them costs
      // only the Domains: the preparations still load, and a Domain chosen before is
      // kept (not cleared) until they can be read again.
      const [list, domainList] = await Promise.all([
        getSubjects({ includeArchived: true }),
        Promise.resolve().then(() => getLearningDomains(false)).catch(() => null),
      ]);
      // Live Domains only: a deleted one is history, never a context to work in.
      const live = domainList?.filter((d) => !d.deleted_at) ?? null;
      failedRef.current = live === null;
      setPreparations(list.filter((p) => !p.is_archived));
      setArchived(list.filter((p) => p.is_archived));
      setListRead(true);
      if (live !== null) setDomains(live);
      setDomainsRead(live !== null);
      setError(null);
      // What a stored choice resolves to against what exists -- including *no* choice, never
      // the first preparation in the list -- is the resolver's job now (resolvePreparation).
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

  // The address: `?prep`, else `?subject`, the old name, read here once for every page (§5.5).
  // On the hubs a slug is tried first, once the list is read (a preparation named "4" is
  // reached by "?subject=4", whichever holds id 4), so nothing is rewritten before that.
  const params = new URLSearchParams(location.search);
  const fromPrep = parsePrepParam(params.get('prep'));
  const rawSubject = fromPrep === null ? params.get('subject') : null;
  const onSlugPath = SLUG_PATHS.includes(location.pathname);
  const bySlug = rawSubject !== null && onSlugPath && listRead
    ? preparations.find((p) => p.slug === rawSubject) ?? null
    : null;
  const fromSubject = rawSubject === null || (onSlugPath && !listRead)
    ? null
    : bySlug?.id ?? parsePrepParam(rawSubject);
  // A slug nothing has: said ("no longer exists"), and the address is left as it is.
  const unmatchedSubject = rawSubject !== null && onSlugPath && listRead && fromSubject === null;
  const prepParam = fromPrep ?? fromSubject;
  const knownDomains = domainsRead ? domains : null;

  // `loaded` is the first successful read, never reset: a later refresh keeps the last
  // resolution until the new lists arrive, so nothing returns to 'resolving' and the gate
  // never swaps out a page that is open.
  const resolution = useMemo(() => resolvePreparation({
    stored, cleared, prepParam, preparations, domains: knownDomains, loaded: listRead, unmatchedSubject,
  }), [stored, cleared, prepParam, preparations, knownDomains, listRead, unmatchedSubject]);

  // `asCleared`: the learner chose no context, which is remembered as a choice (see CLEARED).
  const storeHeader = useCallback((ref: ContextRef | null, asCleared = false) => {
    setStored((current) => (sameRef(current, ref) ? current : ref));
    setCleared(ref === null && asCleared);
    writeStoredContext(ref, asCleared);
  }, []);

  // The two header changes the resolver makes itself -- following a stored preparation into
  // its Domain, adopting an explicit address on an empty header -- and forgetting a stored
  // choice that no longer exists. The render above already shows the result; this keeps it.
  useEffect(() => {
    if (listRead && !sameRef(resolution.header, stored)) storeHeader(resolution.header);
  }, [listRead, resolution.header, stored, storeHeader]);

  // `?subject=` is the old name: rewritten to `prep` in place, with no history entry (§5.5),
  // once the header is known. A standalone header's own preparation is dropped instead, so
  // standalone addresses never carry `prep`.
  const header = resolution.header;
  useEffect(() => {
    if (fromSubject === null || !listRead) return;
    navigate(hrefForPreparation(header, location.pathname + location.search + location.hash, fromSubject), { replace: true });
  }, [fromSubject, listRead, header, location.pathname, location.search, location.hash, navigate]);

  /**
   * The header picker (and the focus-area list): the picked context's Home, always (the
   * learner's ruling 2, Phase 1). The old page and its parameters belonged to the context being
   * left, so nothing of them is kept; it is a new history entry, so Back returns to the old
   * address, where the resolver asks before reopening it in its own context.
   */
  const selectContext = useCallback((ref: ContextRef | null) => {
    storeHeader(ref, ref === null);
    navigate('/');
  }, [storeHeader, navigate]);

  const selectCreatedPreparation = useCallback((id: number) => {
    storeHeader({ kind: 'track', id });
  }, [storeHeader]);

  // The standalone header's own preparation opens its page as it is: standalone addresses
  // never carry `prep`. Any other preparation is named in the address, for the resolver.
  const headerRef = resolution.header;
  const openPreparation = useCallback((id: number, path = '/') => {
    navigate(hrefForPreparation(headerRef, path, id));
  }, [navigate, headerRef]);

  // A standalone preparation's addresses never carry `prep`, so confirming one drops it.
  const confirmElsewhere = useCallback(() => {
    if (!resolution.elsewhere) return;
    const { home } = resolution.elsewhere;
    storeHeader(home);
    if (home.kind === 'track') {
      navigate(withPrep(location.pathname + location.search + location.hash, null), { replace: true });
    }
  }, [resolution.elsewhere, storeHeader, navigate, location.pathname, location.search, location.hash]);

  const context = resolution.header;
  const selectedId = resolution.activeId;
  const prepState = resolution.prepState;
  const domainId = context?.kind === 'domain' ? context.id : null;

  const selected = useMemo(() => {
    if (selectedId === null) return null;
    return preparations.find((s) => s.id === selectedId) ?? null;
  }, [preparations, selectedId]);

  const domain = useMemo(() => {
    if (domainId === null) return null;
    return domains.find((d) => d.id === domainId) ?? null;
  }, [domains, domainId]);

  const elsewhere = useMemo(() => {
    if (!resolution.elsewhere) return null;
    const { prep, home } = resolution.elsewhere;
    const inDomain = home.kind === 'domain';
    return { prep, inDomain, domain: inDomain ? domains.find((d) => d.id === home.id) ?? null : null };
  }, [resolution.elsewhere, domains]);

  const archivedPrep = useMemo(
    () => (prepState === 'unknown' && prepParam !== null ? archived.find((p) => p.id === prepParam) ?? null : null),
    [prepState, prepParam, archived],
  );

  // The active preparation's, when there is one; else the header Domain's.
  // Never computed from a bare id: while resolving there is none, and nothing is offered.
  const capabilities = useMemo<SubjectCapabilityProfile>(() => {
    if (prepState === 'resolving') return RESOLVING_CAPABILITIES;
    if (selected) return getSubjectCapabilities(selected);
    if (domainId !== null) return getDomainCapabilities(domain);
    return UNASSIGNED_CAPABILITIES;
  }, [prepState, selected, domain, domainId]);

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
    if (domain && selectedId === null) {
      return {
        ref: { kind: 'domain', id: domain.id }, name: domain.name, kind: 'domain',
        content_packs: domain.content_packs ?? [], track: null, domain,
      };
    }
    return null;
  }, [selected, selectedId, domain]);

  const value = useMemo<PreparationContextValue>(() => ({
    preparations,
    domains,
    domainsRead,
    selected,
    selectedId,
    context,
    selectContext,
    selectCreatedPreparation,
    active,
    domain,
    scope,
    refresh: load,
    loading,
    error,
    capabilities,
    provided: true,
    prepState,
    elsewhere,
    archivedPrep,
    openPreparation,
    confirmElsewhere,
  }), [preparations, domains, domainsRead, selected, selectedId, context, selectContext, selectCreatedPreparation,
    active, domain, scope,
    load, loading, error, capabilities, prepState, elsewhere, archivedPrep, openPreparation, confirmElsewhere]);

  return (
    <PreparationContext.Provider value={value}>
      {children}
    </PreparationContext.Provider>
  );
};
