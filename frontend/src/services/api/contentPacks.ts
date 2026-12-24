// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { scopeParams, type ContextRef, type Scope } from '../scope';
import type { ContentPackSummary, ContentPackDetail } from '../../types/contentPack';
import { SubjectContentPack, PackFollowers, ChapterRead } from '../../types/subject';
import { api } from './client';

// ==================== Content packs ====================

/** Every shipped built-in pack, latest version -- the "start from a built-in
 *  guide" step's list. */
export const getContentPacks = async () => {
  const res = await api.get<ContentPackSummary[]>('/content-packs');
  return res.data;
};

/** The full pack -- its latest version, or a specific one already pinned by
 *  a preparation. */
export const getContentPack = async (packId: string, version?: number) => {
  const res = await api.get<ContentPackDetail>(`/content-packs/${packId}`, {
    params: version === undefined ? undefined : { version },
  });
  return res.data;
};

/** Attach a built-in pack to a skill preparation: its latest version, or the one
 *  given -- how a preparation in a Domain keeps its own version (an override, §6.2).
 *  A certification is refused: it reads guides through its Domain. */
export const attachContentPack = async (subjectId: number, packId: string, version?: number) => {
  const res = await api.post<SubjectContentPack>(
    `/subjects/${subjectId}/content-packs`,
    version === undefined ? { pack_id: packId } : { pack_id: packId, version },
  );
  return res.data;
};

/** Who moving a Domain's pin of `packId` moves, and who keeps its own (§6.2). */
export const getPackFollowers = async (learningDomainId: number, packId: string) => {
  const res = await api.get<PackFollowers>('/contexts/pack-followers', {
    params: { learning_domain_id: learningDomainId, pack_id: packId },
  });
  return res.data;
};

/** The chapters one preparation marked read in one pack version. None chosen: none. */
export const getChapterReads = async (subjectId: Scope, packId: string, packVersion: number) => {
  if (subjectId === null) return [] as ChapterRead[];
  const res = await api.get<ChapterRead[]>('/chapter-reads', {
    params: { ...scopeParams(subjectId), pack_id: packId, pack_version: packVersion },
  });
  return res.data;
};

/** Mark a chapter read here, in the version this preparation reads. A mark is
 *  activity, never evidence: it changes no topic's status. */
export const markChapterRead = async (subjectId: number | ContextRef, packId: string, packVersion: number, chapterId: string) => {
  const res = await api.put<ChapterRead>('/chapter-reads', {
    ...scopeParams(subjectId), pack_id: packId, pack_version: packVersion, chapter_id: chapterId,
  });
  return res.data;
};

/** Undo a chapter mark. */
export const unmarkChapterRead = async (subjectId: number | ContextRef, packId: string, packVersion: number, chapterId: string) => {
  await api.delete('/chapter-reads', {
    data: { ...scopeParams(subjectId), pack_id: packId, pack_version: packVersion, chapter_id: chapterId },
  });
};

/** Move the pin to a newer version. Never silent -- the learner asked for this. */
export const upgradeContentPack = async (subjectId: number, packId: string, version: number) => {
  const res = await api.put<SubjectContentPack>(
    `/subjects/${subjectId}/content-packs/${packId}`,
    { version },
  );
  return res.data;
};

/** Detach the pack. Learning attempts and saved interview questions stay (D7). */
export const detachContentPack = async (subjectId: number, packId: string) => {
  await api.delete(`/subjects/${subjectId}/content-packs/${packId}`);
};

/** The guides a Domain pins. */
export const getDomainContentPacks = async (id: number) =>
  (await api.get<SubjectContentPack[]>(`/learning-domains/${id}/content-packs`)).data;

/** Pin a built-in pack to a Domain: its latest version, or the one given. */
export const attachDomainContentPack = async (id: number, packId: string, version?: number) =>
  (await api.post<SubjectContentPack>(
    `/learning-domains/${id}/content-packs`,
    version === undefined ? { pack_id: packId } : { pack_id: packId, version },
  )).data;

/** Move a Domain's pin. Every preparation following it moves too; one with its own pin keeps it. */
export const upgradeDomainContentPack = async (id: number, packId: string, version: number) =>
  (await api.put<SubjectContentPack>(`/learning-domains/${id}/content-packs/${packId}`, { version })).data;

export const detachDomainContentPack = async (id: number, packId: string) => {
  await api.delete(`/learning-domains/${id}/content-packs/${packId}`);
};
