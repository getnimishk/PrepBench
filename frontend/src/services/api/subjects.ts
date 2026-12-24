// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import {
  Subject, SubjectCreate, SubjectUpdate, SubjectDeleteResult, SubjectDeletePreview,
} from '../../types/subject';
import { api } from './client';

// ==================== Subjects, Home, Readiness ====================

export const getSubjects = async (options?: { includeArchived?: boolean }) => {
  // The server includes archived preparations by default, and that default is
  // relied on: Home, the Practice hub, Analytics, Exam Setup and the subject page
  // all call this with no arguments. Only the picker asks to hide them.
  const params =
    options?.includeArchived === undefined
      ? undefined
      : { include_archived: options.includeArchived };
  const res = await api.get<Subject[]>('/subjects', { params });
  return res.data;
};

export const getSubject = async (subjectId: number) => {
  const res = await api.get<Subject>(`/subjects/${subjectId}`);
  return res.data;
};

export const createSubject = async (data: SubjectCreate) => {
  const res = await api.post<Subject>('/subjects', data);
  return res.data;
};

export const updateSubject = async (subjectId: number, data: SubjectUpdate) => {
  const res = await api.put<Subject>(`/subjects/${subjectId}`, data);
  return res.data;
};

/** Hide from the picker, keep everything. The reversible half of the danger zone. */
export const archiveSubject = async (subjectId: number, archived: boolean) =>
  updateSubject(subjectId, { is_archived: archived });

/**
 * Destroy a preparation, its questions and its exam evidence.
 *
 * `confirmName` must equal the preparation's name exactly -- a mismatch deletes
 * nothing and throws. Irreversible, and the app has no backup mechanism, so the
 * caller must have collected the typed name before calling this.
 *
 * `previewToken` is the token from `getSubjectDeletePreview`: if what the delete
 * would remove changed since the learner read the list, it is refused with a 409
 * and nothing is deleted -- fetch the preview again and show the new list.
 *
 * The result reports what was destroyed and what was merely unlinked, so the
 * surface can state the outcome rather than repeat the warning.
 */
export const deleteSubject = async (subjectId: number, confirmName: string, previewToken: string) => {
  const res = await api.delete<SubjectDeleteResult>(`/subjects/${subjectId}`, {
    data: { confirm_name: confirmName, preview_token: previewToken },
  });
  return res.data;
};

/** What deleting the preparation would remove and unlink, and the token that pins it. Changes nothing. */
export const getSubjectDeletePreview = async (subjectId: number) =>
  (await api.get<SubjectDeletePreview>(`/subjects/${subjectId}/delete-preview`)).data;
