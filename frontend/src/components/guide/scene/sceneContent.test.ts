// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { describe, expect, it } from 'vitest';
import { LAYOUTS } from './layouts';
import { guidePieces, type GuideScene } from './sceneContent';

/** Every published pack file, as shipped. */
const PACKS = import.meta.glob<{ chapters: { id: string; blocks: { md?: string | null }[] }[] }>(
  '../../../../../backend/app/content/packs/*/v*.json', { import: 'default', eager: true },
);
const pieces = Object.entries(PACKS).flatMap(([file, pack]) => pack.chapters.flatMap(
  (c) => c.blocks.flatMap((b) => guidePieces(b.md ?? '').map((piece) => ({ file, chapter: c.id, piece })))));
const scenes = pieces.flatMap(({ piece }) => ('scene' in piece ? [piece.scene] : []));

describe('the figures written in the guides', () => {
  it('can all be read, and there is at least one', () => {
    expect(pieces.filter(({ piece }) => 'broken' in piece)).toEqual([]);
    expect(scenes.map((s) => s.id)).toContain('what-is-kafka');
  });

  it('each name a layout that can draw them', () => {
    for (const s of scenes) expect([s.id, LAYOUTS[s.layout]?.problem(s)]).toEqual([s.id, null]);
  });
});

describe('what a layout refuses', () => {
  const good = scenes.find((s) => s.id === 'what-is-kafka') as GuideScene;
  const layout = LAYOUTS['what-is-kafka'];
  it.each<[string, Partial<GuideScene>]>([
    ['data', { data: { ...good.data, leaders: [1, 2, 4] } }],
    ['captions', { captions: { ...good.captions, 'group-b': '' } }],
    ['cameras', { cameras: [{ key: 'moon', label: 'Moon' }] }],
    ['state', { steps: [{ ...good.steps[0], state: { focus: 'moon' } }] }],
    ['parts', { parts: good.parts.slice(1) }],
  ])('%s it cannot draw', (field, change) => {
    expect(layout.problem({ ...good, ...change })).toBe(field);
  });
});

describe('what the cluster layout refuses', () => {
  const good = scenes.find((s) => s.id === 'kafka-cluster') as GuideScene;
  const layout = LAYOUTS['kafka-cluster'];
  const failover = (change: object) => ({ data: { ...good.data, failover: { broker: 1, partition: 0, newLeader: 2, ...change } } });
  it.each<[string, string, Partial<GuideScene>]>([
    ['a partition the failed broker does not lead', 'data', failover({ partition: 1 })],
    ['the failed broker taking over from itself', 'data', failover({ newLeader: 1 })],
    ['the middle broker failing', 'data', failover({ broker: 2, partition: 1, newLeader: 3 })],
    ['the coordinator on the failed broker', 'data', { data: { ...good.data, coordinator: 1 } }],
    ['an arrow it does not know', 'state', { steps: [{ ...good.steps[0], state: { show: ['magic'] } }] }],
    ['a state it does not know', 'state', { steps: [{ ...good.steps[0], state: { broken: true } }] }],
  ])('%s', (_, field, change) => {
    expect(layout.problem({ ...good, ...change })).toBe(field);
  });
});

describe('guidePieces', () => {
  it('leaves text with no figure as it is, other code blocks included', () => {
    const md = 'One\n\n```\ncode\n```\n';
    expect(guidePieces(md)).toEqual([{ md }]);
  });

  it('cuts the text round a figure, and reports one that cannot be read', () => {
    expect(guidePieces('Before\n\n```scene\n{oops\n```\n\nAfter')).toEqual([{ md: 'Before' }, { broken: true }, { md: 'After' }]);
    expect(guidePieces('```scene\n{"id":"x"}\n```')).toEqual([{ broken: true }]);
  });
});
