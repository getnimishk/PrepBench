// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { QuestionDifficulty } from '../../types/question';
import {
  SystemDesignPrompt, GeneratePromptRequest, SubmitAttemptRequest, SystemDesignAttempt,
  SystemDesignAnalytics,
} from '../../types/systemDesign';
import { api } from './client';

// System Design API
export const getSystemDesignPrompts = async (params?: {
  skip?: number;
  limit?: number;
  category?: string;
  difficulty?: QuestionDifficulty;
  keyword?: string;
}) => {
  const res = await api.get<{ items: SystemDesignPrompt[]; total: number; skip: number; limit: number }>(
    `/system-design/prompts`,
    { params }
  );
  return res.data;
};

export const getSystemDesignPrompt = async (id: number) => {
  const res = await api.get<SystemDesignPrompt>(`/system-design/prompts/${id}`);
  return res.data;
};

export const generateSystemDesignPrompt = async (req: GeneratePromptRequest) => {
  const res = await api.post<SystemDesignPrompt>(`/system-design/prompts/generate`, req, { timeout: 30000 });
  return res.data;
};

export const submitSystemDesignAttempt = async (req: SubmitAttemptRequest) => {
  // Real synchronous LLM grading call -- give it real headroom, matching the
  // reasoning behind confirmImportBatch's explicit timeout above.
  const res = await api.post<SystemDesignAttempt>(`/system-design/attempts`, req, { timeout: 30000 });
  return res.data;
};

export const getSystemDesignAttempt = async (id: number) => {
  const res = await api.get<SystemDesignAttempt>(`/system-design/attempts/${id}`);
  return res.data;
};

export const getSystemDesignAttempts = async (params?: { skip?: number; limit?: number }) => {
  const res = await api.get<{ items: SystemDesignAttempt[]; total: number; skip: number; limit: number }>(
    `/system-design/attempts`,
    { params }
  );
  return res.data;
};

export const getSystemDesignAnalytics = async () => {
  const res = await api.get<SystemDesignAnalytics>(`/system-design/analytics`);
  return res.data;
};

export interface SystemDesignAttemptHistoryItem {
  attempt_id: number;
  created_at: string;
  grading_status: string;
  overall_score: number | null;
  /** Only between two graded attempts. Absent where a comparison would be invented. */
  change_vs_previous: number | null;
}

/** Every attempt at one prompt, so "am I improving at this" has an answer. */
export const getSystemDesignPromptAttempts = async (promptId: number) => {
  const res = await api.get<{
    prompt_id: number;
    prompt_title: string;
    items: SystemDesignAttemptHistoryItem[];
    graded_count: number;
  }>(`/system-design/prompts/${promptId}/attempts`);
  return res.data;
};

/** What is saved for this design prompt, or the last answer submitted for it. */
export const getSystemDesignDraft = async (promptId: number) => {
  const res = await api.get<{
    prompt_id: number;
    answer_text: string;
    sections?: Record<string, string> | null;
    target_role?: string | null;
    updated_at?: string | null;
    exists: boolean;
  }>(`/system-design/prompts/${promptId}/draft`);
  return res.data;
};

/** Keep what is in the box. */
export const saveSystemDesignDraft = async (
  promptId: number,
  body: { answer_text?: string; sections?: Record<string, string>; target_role?: string | null }
) => {
  const res = await api.put(`/system-design/prompts/${promptId}/draft`, body);
  return res.data;
};

/** Grade an attempt that was saved without a grade. Refused (409) once graded. */
export const regradeSystemDesignAttempt = async (attemptId: number) => {
  const res = await api.post<SystemDesignAttempt>(`/system-design/attempts/${attemptId}/grade`, undefined, { timeout: 60000 });
  return res.data;
};
