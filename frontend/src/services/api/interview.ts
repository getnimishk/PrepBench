// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { scopeParams, type Scope } from '../scope';
import type {
  InterviewSession, InterviewSessionCreate, InterviewSessionReport, PlannedQuestion,
} from '../../types/interviewSession';
import {
  InterviewQuestion, GenerateInterviewQuestionRequest, RoundTypeInfo, InterviewRoundType,
  InterviewQuestionUpdate, InterviewQuestionImportResult, InterviewQuestionSourceSave,
  ImportInterviewQuestionsRequest,
} from '../../types/interviewQuestion';
import { api } from './client';

// Interview Questions API
export const getInterviewRoundTypes = async () => {
  const res = await api.get<RoundTypeInfo[]>(`/interview-questions/round-types`);
  return res.data;
};

export const getInterviewQuestionCategories = async (roundType?: InterviewRoundType) => {
  const res = await api.get<string[]>(`/interview-questions/categories`, { params: { round_type: roundType } });
  return res.data;
};

export const getInterviewQuestions = async (params?: {
  skip?: number;
  limit?: number;
  round_type?: InterviewRoundType;
  category?: string;
  keyword?: string;
  subject_id?: number;
  /** A Domain's own answers (its Say-it list). Never with subject_id. */
  learning_domain_id?: number;
  source_ref?: string;
}) => {
  const res = await api.get<{ items: InterviewQuestion[]; total: number; skip: number; limit: number }>(`/interview-questions`, { params });
  return res.data;
};

/** The questions a session with these settings would ask, without starting it. */
export const planInterviewSession = async (params: {
  round_type: InterviewRoundType; category?: string; question_count: number;
  /** The preparation practising: shared questions and its own. Omitted: shared only. */
  subject_id?: number;
}) => {
  const res = await api.get<PlannedQuestion[]>('/interview-sessions/plan', { params });
  return res.data;
};

export const createInterviewSession = async (body: InterviewSessionCreate) => {
  const res = await api.post<InterviewSession>('/interview-sessions', body);
  return res.data;
};

/** The scope is required: a session holding a preparation's own question is reachable only as
 *  that preparation; one of shared questions only, as any or none. Otherwise a 404, like an
 *  unknown session. */
const sessionScope = (subjectId: number | null) => (subjectId == null ? undefined : { subject_id: subjectId });

export const getInterviewSession = async (id: number, subjectId: number | null) => {
  const res = await api.get<InterviewSession>(`/interview-sessions/${id}`, { params: sessionScope(subjectId) });
  return res.data;
};

export const finishInterviewSession = async (id: number, subjectId: number | null) => {
  const res = await api.post<InterviewSession>(`/interview-sessions/${id}/finish`, undefined, { params: sessionScope(subjectId) });
  return res.data;
};

export const getInterviewSessionReport = async (id: number, subjectId: number | null) => {
  const res = await api.get<InterviewSessionReport>(`/interview-sessions/${id}/report`, { params: sessionScope(subjectId) });
  return res.data;
};

/** The scope is required: the preparation asking reaches the shared library and its own
 *  questions; null (no preparation) reaches the shared library only. Another preparation's
 *  question is a 404, like an unknown id. */
const questionScope = (subjectId: Scope) => (subjectId == null ? undefined : scopeParams(subjectId));

export const getInterviewQuestion = async (id: number, subjectId: Scope) => {
  const res = await api.get<InterviewQuestion>(`/interview-questions/${id}`, { params: questionScope(subjectId) });
  return res.data;
};

export const generateInterviewQuestion = async (req: GenerateInterviewQuestionRequest) => {
  const res = await api.post<InterviewQuestion>(`/interview-questions/generate`, req, { timeout: 30000 });
  return res.data;
};

/** Save a question from built-in content; the same `source_ref` again updates that row. */
export const saveInterviewQuestionFromSource = async (body: InterviewQuestionSourceSave) => {
  const res = await api.put<{ question: InterviewQuestion; created: boolean }>(`/interview-questions/by-source`, body);
  return res.data;
};

export const updateInterviewQuestion = async (id: number, data: InterviewQuestionUpdate, subjectId: number | null) => {
  const res = await api.put<InterviewQuestion>(`/interview-questions/${id}`, data, { params: questionScope(subjectId) });
  return res.data;
};

export const deleteInterviewQuestion = async (id: number, subjectId: number | null) => {
  const res = await api.delete<{ status: string; deleted_id: number }>(`/interview-questions/${id}`, { params: questionScope(subjectId) });
  return res.data;
};

export const importInterviewQuestions = async (req: ImportInterviewQuestionsRequest) => {
  const formData = new FormData();
  formData.append('default_round_type', req.defaultRoundType);
  if (req.defaultCategory) formData.append('default_category', req.defaultCategory);
  if (req.file) formData.append('file', req.file);
  if (req.text) formData.append('text', req.text);
  const res = await api.post<InterviewQuestionImportResult>(`/interview-questions/import`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 30000,
  });
  return res.data;
};
