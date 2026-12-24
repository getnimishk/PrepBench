// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { Question } from '../../types/question';
import { api } from './client';

// Imports API
export interface ValidationErrorItem {
  severity: 'error' | 'warning' | 'info';
  field: string;
  /** What is wrong. */
  message: string;
  /** What to do about it. */
  action?: string | null;
}

export interface ValidatedQuestionItem {
  index: number;
  /** The row in a CSV/Excel file, counting the header as row 1, so it matches
   *  what a spreadsheet shows. Null for formats with no rows. */
  source_row?: number | null;
  /** Null for a row that produced no question at all -- it is still reported,
   *  so a skipped row is seen rather than silently missing from the count. */
  question: Question | null;
  status: 'valid' | 'warning' | 'error';
  issues: ValidationErrorItem[];
}

export interface QuestionValidationReport {
  total_processed: number;
  valid_count: number;
  warning_count: number;
  error_count: number;
  items: ValidatedQuestionItem[];
}

export const validateImportFile = async (file: File) => {
  const formData = new FormData();
  formData.append('file', file);
  const res = await api.post<QuestionValidationReport>(`/imports/validate`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  });
  return res.data;
};

export const confirmImportBatch = async (questions: Question[]) => {
  // Explicit timeout: large batches can take a while, but the backend's own
  // busy_timeout (10s per lock wait) means a genuinely stuck request shouldn't
  // hang the UI forever with no feedback.
  const res = await api.post<{ success_count: number; failed_count: number; errors: string[] }>(
    `/imports/confirm`,
    questions,
    { timeout: 60000 }
  );
  return res.data;
};

export const autoRefineBatch = async (questions: Question[]) => {
  const res = await api.post<Question[]>(`/imports/auto-refine-batch`, questions);
  return res.data;
};

export const repairImportFile = async (file: File) => {
  const formData = new FormData();
  formData.append('file', file);
  const res = await api.post(`/imports/repair`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    responseType: 'blob'
  });
  return res.data;
};
