// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { describe, expect, it } from 'vitest';
import { guidePreviewPath, packSourceLabel, readPreviewVersion, withPreview } from './packSource';
import type { SubjectContentPack } from '../types/subject';

const pack = (extra: Partial<SubjectContentPack> = {}): SubjectContentPack => ({
  pack_id: 'adf', pack_version: 2, latest_version: 3, title: 'Azure Data Factory', ...extra,
});

describe('packSourceLabel', () => {
  it('names each of the four sources in the spec\'s words', () => {
    expect(packSourceLabel(pack({ source: 'domain', domain_name: 'Azure', domain_version: 2 }))).toBe('from Azure · v2');
    expect(packSourceLabel(pack({ source: 'own', domain_name: 'Azure', domain_version: 3 }))).toBe('own pin v2 (Domain: v3)');
    expect(packSourceLabel(pack({ source: 'own', origin: 'migrated' }))).toBe('v2 · kept from before Domains');
    expect(packSourceLabel(pack({ source: 'own', origin: 'learner' }))).toBe('v2');
  });

  it('reads an older payload without a source as the preparation\'s own pin', () => {
    expect(packSourceLabel(pack())).toBe('v2');
  });
});

describe('preview addresses', () => {
  it('round-trips a version and refuses anything that is not a whole version', () => {
    expect(guidePreviewPath('kafka', 2)).toBe('/learn/guides/kafka?preview=2');
    expect(readPreviewVersion(new URLSearchParams('preview=2'))).toBe(2);
    for (const bad of ['', 'preview=', 'preview=0', 'preview=-1', 'preview=2.5', 'preview=v2']) {
      expect(readPreviewVersion(new URLSearchParams(bad))).toBeNull();
    }
  });
});

describe('withPreview', () => {
  it('carries the preview on a path with or without a query, and leaves it alone otherwise', () => {
    expect(withPreview('/learn/guides/adf/ch1', 3)).toBe('/learn/guides/adf/ch1?preview=3');
    expect(withPreview('/learn/guides/adf/ch1?roadmap=1&topic=2', 3)).toBe('/learn/guides/adf/ch1?roadmap=1&topic=2&preview=3');
    expect(withPreview('/learn/guides/adf/ch1', null)).toBe('/learn/guides/adf/ch1');
  });
});
