// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

/** Exam sessions, spaced cards, and a certification's recorded sittings. */

import axios from 'axios';
import { clearDeviceCopies } from '../examOutbox';
import {
  ExamSession, ExamDetail, ExamCreateRequest, SaveAnswerRequest, ExamPreview, MockHistoryItem,
} from '../../types/exam';
import type { SpacedDeck, SpacedGrade, SpacedGradeResult } from '../../types/spaced';
import { ExamSitting, ExamSittingCreate, UnfinishedSession } from '../../types/subject';
import { api } from './client';

// Exams API
export const startExam = async (req: ExamCreateRequest) => {
  const res = await api.post<ExamSession>(`/exams`, req);
  return res.data;
};

/** Due spaced-repetition cards, most overdue first. Pass the picked preparation. */
export const getSpacedDeck = async (subjectId?: number | null, limit?: number, domain?: string | null) => {
  const params: Record<string, number | string> = {};
  if (subjectId) params.subject_id = subjectId;
  if (limit) params.limit = limit;
  if (domain) params.domain = domain;
  const res = await api.get<SpacedDeck>('/spaced/deck', { params });
  return res.data;
};

/** How well a due card came back. Refused (409) if the card is no longer due. */
export const gradeSpacedCard = async (questionId: number, grade: SpacedGrade) => {
  const res = await api.post<SpacedGradeResult>('/spaced/grades', { question_id: questionId, grade });
  return res.data;
};

/** What `startExam(req)` would draw from, without starting it -- or the refusal. */
export const previewExam = async (req: ExamCreateRequest) => {
  const res = await api.post<ExamPreview>(`/exams/preview`, req);
  return res.data;
};

/** Throw away an unfinished session. A submitted one is refused (409). */
export const discardExam = async (sessionId: number) => {
  try {
    await api.delete(`/exams/${sessionId}`);
  } catch (err) {
    // Already gone, as after a discard whose reply was lost.
    if (axios.isAxiosError(err) && err.response?.status === 404) clearDeviceCopies(sessionId);
    throw err;
  }
  // Its answers on this device go with it: the id can be given to a later paper.
  clearDeviceCopies(sessionId);
};

/** The mocks sat for a preparation, newest first. */
export const getMockHistory = async (subjectId: number, limit = 20) => {
  const res = await api.get<MockHistoryItem[]>(`/subjects/${subjectId}/mocks`, { params: { limit } });
  return res.data;
};

/** Every unfinished session this preparation may own, newest first, with no time
 *  bound, and whose it is (Domain navigation Phase 3, D18). */
export const getUnfinishedSessions = async (subjectId: number) =>
  (await api.get<UnfinishedSession[]>(`/subjects/${subjectId}/sessions/unfinished`)).data;

/** A certification's recorded exam sittings, newest first. A skill has none. */
export const getSittings = async (subjectId: number) =>
  (await api.get<ExamSitting[]>(`/subjects/${subjectId}/sittings`)).data;

/** Record a sitting, or a correction (`supersedes_id`). Nothing is edited or deleted. */
export const recordSitting = async (subjectId: number, body: ExamSittingCreate) =>
  (await api.post<ExamSitting>(`/subjects/${subjectId}/sittings`, body)).data;

export const getExamDetails = async (sessionId: number) => {
  const res = await api.get<ExamDetail>(`/exams/${sessionId}`);
  return res.data;
};

export const saveExamAnswer = async (sessionId: number, req: SaveAnswerRequest) => {
  // A save with no answer after this long is treated like one that never
  // arrived: the runner keeps the answer and sends it again, which is safe
  // because the server replaces a question's answer rather than adding one.
  // Longer than the backend's 10s lock wait, so a busy database is not mistaken
  // for a missing server.
  const res = await api.post<ExamSession>(`/exams/${sessionId}/answer`, req, { timeout: 15000 });
  return res.data;
};

export const finishExam = async (sessionId: number) => {
  const res = await api.post<ExamDetail>(`/exams/${sessionId}/finish`);
  return res.data;
};

export const markAnswerReviewed = async (sessionId: number, questionId: number) => {
  const res = await api.post(`/exams/${sessionId}/answers/${questionId}/reviewed`);
  return res.data;
};
