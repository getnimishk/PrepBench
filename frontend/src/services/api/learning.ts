// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

/** Learning attempts, and the two read models over them: Workspace and Evidence. */

import { scopeParams, type Scope } from '../scope';
import type { WireLearningAttempt } from '../../types/learning';
import type { EvidenceResponse, WorkspaceResponse } from '../../types/portfolio';
import { api } from './client';

export const getLearningAttempts = async (params?: { subject_id?: number; learning_domain_id?: number; concept_id?: string }) => {
  const res = await api.get<WireLearningAttempt[]>('/learning/attempts', params ? { params } : undefined);
  return res.data;
};

/** Open an attempt. Idempotent on attempt_uid: a retry returns the one that exists. */
export const startLearningAttempt = async (body: {
  attempt_uid: string; challenge_id: string; concept_id: string;
  scenario_fingerprint: string; mode: string; started_at?: string; hint_count: number;
  subject_id?: number;
  /** A Domain's attempt instead (Domains spec §6.9). Never both. */
  learning_domain_id?: number;
}) => {
  const res = await api.post<WireLearningAttempt>('/learning/attempts', body);
  return res.data;
};

/**
 * One transition at a time. A second prediction is refused by the server.
 *
 * `subjectId` is the preparation the attempt belongs to -- null for one that has none (the
 * Chart Sandbox's). Required, so no caller leaves it out by accident: the server answers
 * another preparation's attempt as not found.
 */
export const patchLearningAttempt = async (
  attemptUid: string, body: Record<string, unknown>, subjectId: Scope,
) => {
  const res = await api.patch<WireLearningAttempt>(
    `/learning/attempts/${encodeURIComponent(attemptUid)}`, body,
    subjectId === null ? undefined : { params: scopeParams(subjectId) },
  );
  return res.data;
};

const portfolioScope = (subjectId: Scope) =>
  subjectId === null ? undefined : { params: scopeParams(subjectId) };

/** The learner's own work in one scope. null asks for work that belongs to no preparation, never all. */
export const getWorkspace = async (subjectId: Scope) => {
  const res = await api.get<WorkspaceResponse>('/workspace', portfolioScope(subjectId));
  return res.data;
};

/** What the record shows was demonstrated in one scope. null: work that belongs to no preparation. */
export const getEvidence = async (subjectId: Scope) => {
  const res = await api.get<EvidenceResponse>('/evidence', portfolioScope(subjectId));
  return res.data;
};
