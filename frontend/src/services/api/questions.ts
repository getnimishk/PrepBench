// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import {
  Question, QuestionDifficulty, QuestionType, QuestionOutcome, QuestionBankSummary,
} from '../../types/question';
import { api } from './client';

// Questions API
export const getQuestions = async (params?: {
  skip?: number;
  limit?: number;
  keyword?: string;
  domain?: string;
  topic?: string;
  certification?: string;
  /** Only this preparation's questions. Omit for the whole bank. */
  subject_id?: number;
  difficulty?: QuestionDifficulty;
  question_type?: QuestionType;
  is_reviewed?: boolean;
  outcome?: QuestionOutcome;
  /** Adds each question's evidence: answers, correct, missed, due. */
  include_evidence?: boolean;
}) => {
  const res = await api.get<{ items: Question[]; total: number; skip: number; limit: number }>(`/questions`, { params });
  return res.data;
};

export const getQuestionBankSummary = async (subjectId?: number | null) => {
  const res = await api.get<QuestionBankSummary>('/questions/summary', {
    params: subjectId ? { subject_id: subjectId } : undefined,
  });
  return res.data;
};

/** The values each question filter can take. Pass a preparation for its own. */
export const getQuestion = async (id: number) => {
  const res = await api.get<Question>(`/questions/${id}`);
  return res.data;
};

export const getQuestionFilters = async (subjectId?: number | null) => {
  const res = await api.get<{
    certifications: string[];
    domains: string[];
    topics: string[];
    difficulties: string[];
  }>(`/questions/filters`, { params: subjectId ? { subject_id: subjectId } : undefined });
  return res.data;
};

export const createQuestion = async (data: Partial<Question>) => {
  const res = await api.post<Question>(`/questions`, data);
  return res.data;
};

export const updateQuestion = async (id: number, data: Partial<Question>) => {
  const res = await api.put<Question>(`/questions/${id}`, data);
  return res.data;
};

export interface DistractorAnalysis {
  option_letter: string;
  option_text: string;
  is_correct: boolean;
  critique: string;
  suggested_option_text?: string;
}

export interface QuestionResearchResponse {
  question_id: number;
  scrum_guide_citation: string;
  accuracy_status: 'compliant' | 'needs_review';
  accuracy_explanation: string;
  distractor_analyses: DistractorAnalysis[];
  suggested_explanation?: string;
  suggested_stem?: string;
}

export const researchQuestion = async (id: number) => {
  const res = await api.post<QuestionResearchResponse>(`/questions/${id}/research`);
  return res.data;
};

export const deleteQuestion = async (id: number) => {
  await api.delete(`/questions/${id}`);
};

export const clearAllQuestions = async () => {
  const res = await api.delete<{ message: string; deleted_count: number }>(`/questions/clear-all`);
  return res.data;
};

export const bulkDeleteQuestions = async (ids: number[]) => {
  const res = await api.delete<{ message: string; deleted_count: number }>(`/questions/bulk`, {
    data: { ids },
  });
  return res.data;
};
