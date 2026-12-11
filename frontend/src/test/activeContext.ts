// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import type { ActiveContext } from '../context/PreparationContext';
import { getSubjectCapabilities, UNASSIGNED_CAPABILITIES } from '../services/capabilities';
import type { Subject } from '../types/subject';

/**
 * What `usePreparation()` gives for a chosen Track, for tests that mock the provider:
 * `selected`, `selectedId`, and the context-neutral `active` and `scope` beside them.
 */
export function trackContext<T extends { id: number; name: string; kind?: string; content_packs?: unknown[] }>(
  subject: T | null,
) {
  if (!subject) return { selected: null, selectedId: null, active: null, scope: null, domain: null };
  const active = {
    ref: { kind: 'track', id: subject.id },
    name: subject.name,
    kind: subject.kind ?? 'skill',
    content_packs: subject.content_packs ?? [],
    track: subject,
    domain: null,
  } as unknown as ActiveContext;
  return { selected: subject, selectedId: subject.id, active, scope: subject.id, domain: null };
}

/**
 * A mocked `usePreparation()` value given as a Track (`selected`) gains what the provider
 * derives from it, unless the test set it: `active`, `scope`, `domain` and `capabilities`.
 * Wrap a mock in it: `usePreparation: () => withActive(mockPreparation())`.
 */
export function withActive<V extends Record<string, unknown>>(value: V): V {
  if (!value || value.active !== undefined) return value;
  // A mock that gives only `selectedId` names its Track from `preparations`, if it can.
  const byId = value.selected === undefined && typeof value.selectedId === 'number'
    ? ((value.preparations as { id: number; name: string }[] | undefined)?.find((p) => p.id === value.selectedId)
      ?? { id: value.selectedId, name: `Preparation ${value.selectedId}` })
    : null;
  const selected = (value.selected ?? byId) as Parameters<typeof trackContext>[0];
  const { active, scope, domain } = trackContext(selected);
  return {
    domains: [], context: selected ? { kind: 'track', id: selected.id } : null,
    // Navigation design §5.1: what the resolver gives a chosen Track, unless the test set it.
    prepState: selected ? 'ok' : 'none', elsewhere: null, openPreparation: () => {}, confirmElsewhere: () => {},
    ...value, active, scope, domain,
    capabilities: value.capabilities
      ?? (selected ? getSubjectCapabilities(selected as unknown as Subject) : UNASSIGNED_CAPABILITIES),
  };
}
