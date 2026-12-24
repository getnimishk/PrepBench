// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import {
  LearningDomain, LearningDomainDeletePreview, LearningDomainDeleteResult, SubjectDomainResult,
} from '../../types/subject';
import { api } from './client';

// ==================== Domains ====================

/** Live Domains with their preparations; with `includeDeleted`, the tombstones too, last. */
export const getLearningDomains = async (includeDeleted = false) => {
  const res = await api.get<LearningDomain[]>('/learning-domains', {
    params: includeDeleted ? { include_deleted: true } : undefined,
  });
  return res.data;
};

/** Create a Domain. It moves nothing: preparations go in only when put there. */
export const createLearningDomain = async (body: { name: string; description?: string | null }) =>
  (await api.post<LearningDomain>('/learning-domains', body)).data;

/** Rename or describe a live Domain. */
export const updateLearningDomain = async (id: number, body: { name?: string; description?: string | null }) =>
  (await api.put<LearningDomain>(`/learning-domains/${id}`, body)).data;

export const getLearningDomainDeletePreview = async (id: number) =>
  (await api.get<LearningDomainDeletePreview>(`/learning-domains/${id}/delete-preview`)).data;

/** A tombstone when it has history of its own, removed when it has none. */
export const deleteLearningDomain = async (id: number) =>
  (await api.delete<LearningDomainDeleteResult>(`/learning-domains/${id}`)).data;

/** Put a preparation in a Domain, move it to another, or make it standalone (null). */
export const setSubjectLearningDomain = async (subjectId: number, learningDomainId: number | null) =>
  (await api.put<SubjectDomainResult>(`/subjects/${subjectId}/learning-domain`, {
    learning_domain_id: learningDomainId,
  })).data;

/** The learner's order of a Domain's preparations: every one of them, once. */
export const setLearningDomainOrder = async (domainId: number, subjectIds: number[]) =>
  (await api.put<LearningDomain>(`/learning-domains/${domainId}/order`, { subject_ids: subjectIds })).data;
