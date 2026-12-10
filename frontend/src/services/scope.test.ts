// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { describe, expect, it } from 'vitest';
import { plainScope, roadmapOwner, scopeParams, trackLinked } from './scope';

const domain = { kind: 'domain' as const, id: 3 };

describe('roadmapOwner (Domains spec §6.3)', () => {
  it('gives a Track the roadmaps linked to it and the ones its Domain gives it, started or not', () => {
    expect(roadmapOwner(6, { associated_subject_ids: [6], status_here: 'available' })).toBe(6);
    expect(roadmapOwner(6, { associated_subject_ids: [], status_here: 'inherited' })).toBe(6);
    expect(roadmapOwner(6, { associated_subject_ids: [], status_here: 'active' })).toBe(6);
    expect(roadmapOwner({ kind: 'track', id: 6 }, { associated_subject_ids: [], status_here: 'inherited' })).toBe(6);
  });

  it('never gives a Track another context\'s roadmap or a loose one', () => {
    expect(roadmapOwner(6, { associated_subject_ids: [2], status_here: null })).toBeNull();
    expect(roadmapOwner(6, { associated_subject_ids: [], status_here: 'unassociated' })).toBeNull();
  });

  it('gives a Domain its roadmaps by their status there, never by the Tracks listed', () => {
    expect(roadmapOwner(domain, { associated_subject_ids: [], status_here: 'available' })).toEqual(domain);
    expect(roadmapOwner(domain, { associated_subject_ids: [3], status_here: null })).toBeNull();
    expect(roadmapOwner(null, { associated_subject_ids: [6], status_here: 'active' })).toBeNull();
  });
});

describe('trackLinked', () => {
  it('is only the Track\'s own link, never one its Domain gives it', () => {
    expect(trackLinked(6, { associated_subject_ids: [6] })).toBe(true);
    expect(trackLinked(6, { associated_subject_ids: [] })).toBe(false);
  });
});

describe('scopeParams and plainScope', () => {
  it('names one context, never both', () => {
    expect(scopeParams(6)).toEqual({ subject_id: 6 });
    expect(scopeParams({ kind: 'track', id: 6 })).toEqual({ subject_id: 6 });
    expect(scopeParams(domain)).toEqual({ learning_domain_id: 3 });
    expect(scopeParams(null)).toEqual({});
    expect(plainScope({ kind: 'track', id: 6 })).toBe(6);
    expect(plainScope(domain)).toEqual(domain);
  });
});
