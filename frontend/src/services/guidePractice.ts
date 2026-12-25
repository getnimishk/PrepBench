// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import type { ContentPackDetail } from '../types/contentPack';
import type { LabExperiment } from './adfLab/experiments';
import { ADF_LAB, type LabSpec } from './adfLab/lab';
import { DATABRICKS_LAB } from './databricksLab/lab';
import { KAFKA_LAB } from './kafkaLab/lab';

/**
 * What a guide's chapters can be practised with. A written scenario and a hands-on lab name their
 * chapter; an experiment names chapters of the pack, and a version whose chapters are its own (Kafka
 * v3) says which chapter is enough for which experiment (`experiments`).
 */

type Pack = Pick<ContentPackDetail, 'pack_id' | 'version' | 'chapters' | 'scenario_levels' | 'experiments' | 'labs'>;

export const labOf = (packId: string | undefined): LabSpec | null =>
  [ADF_LAB, KAFKA_LAB, DATABRICKS_LAB].find((l) => l.packId === packId) ?? null;

/** The built experiments that practise a chapter. */
export const experimentsFor = (pack: Pack, chapterId: string): LabExperiment[] =>
  (labOf(pack.pack_id)?.experiments ?? []).filter((e) => e.ready && (
    e.chapters.some((c) => c.id === chapterId)
    || (pack.experiments ?? []).some((x) => x.slug === e.slug && x.chapter === chapterId)));

/**
 * The chapters an experiment can send the reader to, in the version they read: never one that
 * version doesn't have. With the pack unread (`null`), the experiment's own list.
 */
export function chaptersFor(pack: Pack | null, experiment: LabExperiment): { id: string; title: string }[] {
  if (!pack) return experiment.chapters;
  return pack.chapters.filter((c) => experimentsFor(pack, c.id).some((e) => e.slug === experiment.slug))
    .map(({ id, title }) => ({ id, title }));
}

/**
 * Where a fact from chapter `id` of the version the lab was written from is, for someone reading `pack`:
 * its number there, or the original version by name when theirs doesn't teach it.
 */
function whereIs(lab: LabSpec, pack: Pack, experiment: LabExperiment, id: string): string {
  const numberOf = (chapterId: string | undefined) => pack.chapters.findIndex((c) => c.id === chapterId) + 1;
  const n = numberOf(id) || numberOf((pack.experiments ?? []).find((x) => x.slug === experiment.slug)?.chapter);
  return n ? `chapter ${n}` : `version ${lab.writtenFrom!.version}, chapter ${lab.writtenFrom!.chapters.indexOf(id) + 1}`;
}

/** A fact's label with its chapter number in the version being read. With the guide unread, no number. */
export function factLabel(lab: LabSpec, pack: Pack | null, experiment: LabExperiment, label: string): string {
  const from = lab.writtenFrom;
  if (!from) return label;
  return label.replace(/ \(chapter (\d+)\):/, (_, n) =>
    (pack ? ` (${whereIs(lab, pack, experiment, from.chapters[Number(n) - 1])}):` : ':'));
}

/** The guide a Retrieve quote is from. It is word for word, so another version names the original. */
export function quoteSource(lab: LabSpec, pack: Pack | null, chapterId: string): string {
  const from = lab.writtenFrom;
  if (!from || !pack || pack.version === from.version) return lab.guideName;
  return `${lab.guideName} (version ${from.version}, chapter ${from.chapters.indexOf(chapterId) + 1})`;
}

/** The phase a chapter is in ("Phase 1 · Introduction"), when the guide has phases and it is in one. */
export const phaseOf = (pack: Pick<ContentPackDetail, 'chapter_groups'>, chapterId: string): string | null =>
  (pack.chapter_groups ?? []).find((g) => g.chapters.includes(chapterId))?.title ?? null;

/** A hands-on lab's page, in its pack's lab. */
export const handsOnPath = (lab: LabSpec, labId: string): string => `${lab.basePath}/hands-on/${labId}`;
