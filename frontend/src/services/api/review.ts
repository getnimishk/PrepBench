// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { CheckResult, ReviewCounts, ReviewQueue } from '../../types/review';
import { api } from './client';

/**
 * Today's review: the newest unreviewed misses, with their explanations.
 *
 * No limit is sent. The server sizes the queue from the daily review cap in
 * Settings; a fixed 20 here used to make any cap above 20 do nothing.
 */
/** How much review is waiting, without building the queue. */
export const getReviewCounts = async (subjectId?: number | null) => {
  const res = await api.get<ReviewCounts>('/review/counts', {
    params: subjectId ? { subject_id: subjectId } : undefined,
  });
  return res.data;
};

export const getReviewQueue = async (subjectId?: number | null) => {
  const res = await api.get<ReviewQueue>('/review/queue', {
    params: subjectId ? { subject_id: subjectId } : undefined,
  });
  return res.data;
};

/**
 * Answer the check, and find out whether the explanation landed.
 *
 * Also marks the miss read: reaching the check means the explanation was
 * worked through, which is a stronger claim than the old one -- that the page
 * had been open.
 */
export const submitReviewCheck = async (body: {
  answer_id: number;
  question_id: number;
  selected_option_ids: number[];
  confidence_level?: 'low' | 'medium' | 'high' | 'not_set';
}) => {
  const res = await api.post<CheckResult>('/review/checks', {
    confidence_level: 'not_set',
    ...body,
  });
  return res.data;
};
