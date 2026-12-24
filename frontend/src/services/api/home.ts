// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import {
  DailyGoals, HomeSummary, ActivityItem, FormatCoverage, OtherPreparation, FocusTopic,
} from '../../types/subject';
import { api } from './client';

export const getHomeSummary = async () => {
  const res = await api.get<HomeSummary>('/home');
  return res.data;
};

/** The timeline. With a preparation, only that preparation's exam sessions. */
export const getActivity = async (limit = 40, subjectId?: number | null) => {
  const res = await api.get<ActivityItem[]>('/home/activity', {
    params: subjectId ? { limit, subject_id: subjectId } : { limit },
  });
  return res.data;
};

export const getOtherPreparation = async () => {
  const res = await api.get<OtherPreparation[]>('/home/other-preparation');
  return res.data;
};

/** The two standing daily goals. Pass the selected preparation for its
 *  certification goal; without one, `certification` comes back null. */
export const getDailyGoals = async (subjectId?: number | null) => {
  const res = await api.get<DailyGoals>('/home/daily-goals', {
    params: subjectId ? { subject_id: subjectId } : undefined,
  });
  return res.data;
};

/**
 * The weak topics, worst first, with the counts behind them.
 *
 * Same query as the weak-topic drill, so the list Home shows and the
 * questions Practice draws can never disagree. Pass the preparation the list is
 * shown under: topic names repeat across banks.
 */
export const getFocusTopics = async (subjectId?: number | null) => {
  const res = await api.get<FocusTopic[]>('/home/focus-topics', {
    params: subjectId ? { subject_id: subjectId } : undefined,
  });
  return res.data;
};

export const getSubjectCoverage = async (subjectId: number) => {
  const res = await api.get<FormatCoverage[]>(`/home/subjects/${subjectId}/coverage`);
  return res.data;
};
