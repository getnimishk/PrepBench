// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { PracticeRecording, RecordingAnalysis, RecordingAnalytics } from '../../types/recording';
import { API_BASE, api } from './client';

// Recordings API
export const uploadRecording = async (
  blob: Blob,
  title: string,
  durationSeconds: number,
  interviewQuestionId?: number,
  extra?: { sessionId?: number; planNote?: string; subjectId?: number | null },
) => {
  const formData = new FormData();
  formData.append('file', blob, 'recording.webm');
  formData.append('title', title);
  formData.append('duration_seconds', String(durationSeconds));
  if (interviewQuestionId !== undefined) {
    formData.append('interview_question_id', String(interviewQuestionId));
  }
  if (extra?.sessionId !== undefined) formData.append('session_id', String(extra.sessionId));
  if (extra?.planNote) formData.append('plan_note', extra.planNote);
  // The preparation recording: its question must be shared or its own.
  if (extra?.subjectId != null) formData.append('subject_id', String(extra.subjectId));
  const res = await api.post<PracticeRecording>(`/recordings`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 30000,
  });
  return res.data;
};

export const getRecordings = async (params?: { skip?: number; limit?: number; interview_question_id?: number }) => {
  const res = await api.get<{ items: PracticeRecording[]; skip: number; limit: number }>(`/recordings`, { params });
  return res.data;
};

export const getRecording = async (id: number) => {
  const res = await api.get<PracticeRecording>(`/recordings/${id}`);
  return res.data;
};

export const deleteRecording = async (id: number) => {
  const res = await api.delete<{ status: string; deleted_id: number }>(`/recordings/${id}`);
  return res.data;
};

export const getRecordingAudioUrl = (id: number) => `${API_BASE}/recordings/${id}/audio`;

export const analyzeRecording = async (id: number, provider?: string) => {
  // Real synchronous LLM audio-analysis call -- give it real headroom.
  const res = await api.post<RecordingAnalysis>(`/recordings/${id}/analyze`, { provider }, { timeout: 60000 });
  return res.data;
};

export const getRecordingAnalysis = async (id: number) => {
  const res = await api.get<RecordingAnalysis>(`/recordings/${id}/analysis`);
  return res.data;
};

export const getRecordingAnalytics = async () => {
  const res = await api.get<RecordingAnalytics>(`/recordings/analytics`);
  return res.data;
};
