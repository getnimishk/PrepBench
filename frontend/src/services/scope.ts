// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

/**
 * Which learning context a request is asked in (Domains spec §5): a Track (a
 * preparation), a Domain, or none. Kept apart from the API client so the helpers
 * that build ids and requests can use it without importing the client.
 */

/** A learning context named without loading it. */
export interface ContextRef { kind: 'track' | 'domain'; id: number }

/** The context a request is asked in: a Track's id (as every older caller passes it),
 *  a ContextRef (a Domain, or a Track), or null for no context -- never "all". */
export type Scope = number | ContextRef | null;

/** The query (or body) fields that name a scope: `subject_id` or `learning_domain_id`, never both. */
/** A scope as older callers name it: a Track by its bare id, a Domain by its ref. */
export const plainScope = (scope: Scope): Scope =>
  (scope !== null && typeof scope === 'object' && scope.kind === 'track' ? scope.id : scope);

/**
 * The context whose own a roadmap is, as the screens that read evidence or questions
 * for it need. Null for anything else -- never another context's.
 * - A Domain: by its status here (`associated_subject_ids` lists Tracks only).
 * - A Track: associated with it, or given it by its Domain -- `inherited` before Start
 *   here and `active` after, neither of which puts the Track in `associated_subject_ids`
 *   (spec §6.3: an inherited roadmap is the Track's own).
 */
export const roadmapOwner = (
  scope: Scope,
  roadmap: { associated_subject_ids?: number[] | null; status_here?: string | null },
): number | ContextRef | null => {
  if (scope === null) return null;
  if (typeof scope === 'object' && scope.kind === 'domain') {
    return ['active', 'available', 'archived'].includes(roadmap.status_here ?? '') ? scope : null;
  }
  const id = typeof scope === 'number' ? scope : scope.id;
  const own = (roadmap.associated_subject_ids ?? []).includes(id)
    || ['active', 'inherited'].includes(roadmap.status_here ?? '');
  return own ? id : null;
};

/** Whether the Track itself is associated with the roadmap -- what Unlink removes. A roadmap
 *  its Domain gives it is its own (`roadmapOwner`) but not linked to it: it has nothing to unlink. */
export const trackLinked = (trackId: number, roadmap: { associated_subject_ids?: number[] | null }): boolean =>
  (roadmap.associated_subject_ids ?? []).includes(trackId);

export const scopeParams = (scope: Scope): Record<string, number> => {
  if (scope === null) return {};
  if (typeof scope === 'number') return { subject_id: scope };
  return scope.kind === 'track' ? { subject_id: scope.id } : { learning_domain_id: scope.id };
};
