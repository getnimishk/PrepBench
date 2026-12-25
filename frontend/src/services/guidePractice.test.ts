// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { describe, expect, it } from 'vitest';
import v2 from '../../../backend/app/content/packs/kafka/v2.json';
import v3 from '../../../backend/app/content/packs/kafka/v3.json';
import type { ContentPackDetail } from '../types/contentPack';
import { KAFKA_LAB, KAFKA_LAB_EXPERIMENTS } from './kafkaLab/lab';
import { KAFKA_DEFINITIONS } from './kafkaLab/definitions';
import { chaptersFor, experimentsFor, factLabel, phaseOf, quoteSource } from './guidePractice';

const V2 = v2 as unknown as ContentPackDetail;
const V3 = v3 as unknown as ContentPackDetail;
const experiment = (slug: string) => KAFKA_LAB_EXPERIMENTS.find((e) => e.slug === slug)!;

describe('what a guide can be practised with', () => {
  it('names the phase a chapter is in, when it is in one', () => {
    expect(phaseOf(V3, 'first-cluster')).toBe('Phase 1 · Introduction');
    expect(phaseOf(V3, 'delivery')).toBeNull();
    expect(phaseOf(V2, 'consumer')).toBeNull();
  });

  it('names only experiments the lab has', () => {
    for (const e of V3.experiments!) expect(experimentsFor(V3, e.chapter).map((x) => x.slug)).toContain(e.slug);
  });

  it('sends an experiment only to chapters the version has', () => {
    expect(chaptersFor(V3, experiment('groups')).map((c) => c.id)).toEqual(['kafka-core-concepts']);
    expect(chaptersFor(V3, experiment('replication'))).toEqual([]);
    expect(chaptersFor(V2, experiment('groups')).map((c) => c.id)).toEqual(['consumer', 'rebalancing']);
    expect(chaptersFor(null, experiment('groups'))).toEqual(experiment('groups').chapters);
  });

  it('numbers a fact by its chapter in the version being read', () => {
    const labels = (pack: ContentPackDetail | null, slug: keyof typeof KAFKA_DEFINITIONS) => KAFKA_DEFINITIONS[slug].flatMap((d) => d.couplings)
      .filter((c) => c.type === 'fact').map((c) => factLabel(KAFKA_LAB, pack, experiment(slug), c.uiLabel));
    expect(KAFKA_LAB.writtenFrom!.chapters).toEqual(V2.chapters.map((c) => c.id));
    for (const e of KAFKA_LAB_EXPERIMENTS) {
      // Version 2 is what they were written from, so nothing changes there.
      expect(labels(V2, e.slug)).toEqual(KAFKA_DEFINITIONS[e.slug].flatMap((d) => d.couplings).filter((c) => c.type === 'fact').map((c) => c.uiLabel));
      expect(labels(null, e.slug).join()).not.toMatch(/\(chapter/);
    }
    for (const l of labels(V3, 'groups')) expect(l).toMatch(/^From the Kafka guide \(chapter 3\): /);
    // Version 3 has a delivery chapter, but no chapter on replication yet.
    expect(labels(V3, 'commits').join()).toMatch(/\(chapter 9\): saving the position/);
    expect(labels(V3, 'replication').join()).toMatch(/\(version 2, chapter 12\): acks=all/);
    expect(quoteSource(KAFKA_LAB, V2, 'consumer')).toBe('the Kafka guide');
    expect(quoteSource(KAFKA_LAB, V3, 'consumer')).toBe('the Kafka guide (version 2, chapter 7)');
  });
});
