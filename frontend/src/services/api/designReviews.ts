// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { QuestionDifficulty } from '../../types/question';
import {
  DesignReviewSummary, DesignReviewDetail, DesignReviewAttempt, DesignReviewAnalytics,
  SubmitDesignReviewAttemptRequest,
} from '../../types/designReview';
import { api } from './client';

// ==================== Design Review ====================

export const getDesignReviews = async (params?: {
  skip?: number;
  limit?: number;
  domain?: string;
  axis_label?: string;
  difficulty?: QuestionDifficulty;
  keyword?: string;
}) => {
  const res = await api.get<{ items: DesignReviewSummary[]; total: number }>(
    '/design-reviews',
    { params }
  );
  return res.data;
};

export const getDesignReview = async (reviewId: number) => {
  const res = await api.get<DesignReviewDetail>(`/design-reviews/${reviewId}`);
  return res.data;
};

export const getDesignReviewDomains = async () => {
  const res = await api.get<string[]>('/design-reviews/domains');
  return res.data;
};

export const getDesignReviewAxes = async () => {
  const res = await api.get<string[]>('/design-reviews/axes');
  return res.data;
};

export const getDesignReviewAnalytics = async () => {
  const res = await api.get<DesignReviewAnalytics>('/design-reviews/analytics');
  return res.data;
};

export const submitDesignReviewAttempt = async (
  req: SubmitDesignReviewAttemptRequest
) => {
  const res = await api.post<DesignReviewAttempt>('/design-reviews/attempts', req);
  return res.data;
};

/** Seek a verdict for an attempt committed without one. Refused (409) once it has one. */
export const regradeDesignReviewAttempt = async (attemptId: number) => {
  const res = await api.post<DesignReviewAttempt>(`/design-reviews/attempts/${attemptId}/grade`, undefined, { timeout: 60000 });
  return res.data;
};

export const getLatestDesignReviewAttempt = async (reviewId: number) => {
  const res = await api.get<DesignReviewAttempt | null>(
    `/design-reviews/${reviewId}/latest-attempt`
  );
  return res.data;
};
