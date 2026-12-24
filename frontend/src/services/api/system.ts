// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

/** The app itself: settings, storage, notifications, search and the learner's profile. */

import { AppSettings } from '../../types/settings';
import type { AboutReport, AppNotification, ReviewScheduleRules, StorageReport } from '../../types/system';
import type { SearchResponse } from '../../types/search';
import type { Profile, ProfileUpdate } from '../../types/profile';
import { api } from './client';

// Settings API
export const getSettings = async () => {
  const res = await api.get<AppSettings>(`/settings`);
  return res.data;
};

export const updateSettings = async (data: Partial<AppSettings>) => {
  const res = await api.put<AppSettings>(`/settings`, data);
  return res.data;
};

export const getStorageReport = async () => {
  const res = await api.get<StorageReport>('/system/storage');
  return res.data;
};

/** Where the browser downloads a consistent copy of the database from. */
export const backupDownloadUrl = () => `${api.defaults.baseURL ?? ''}/system/backup`;

export const getAboutReport = async () => {
  const res = await api.get<AboutReport>('/system/about');
  return res.data;
};

export const getReviewScheduleRules = async () => {
  const res = await api.get<ReviewScheduleRules>('/system/review-schedule');
  return res.data;
};

/** Alerts derived from the evidence right now, filtered by the triggers turned on. */
export const getNotifications = async () => {
  const res = await api.get<{ items: AppNotification[] }>('/notifications');
  return res.data.items;
};

export const resetApplication = async () => {
  const res = await api.post<{ status: string; message: string }>(`/settings/reset-app`);
  return res.data;
};

/**
 * Questions, study guide sections, roadmaps, topics and recordings matching
 * `query`. Scoped to the preparation when one is given; recordings belong to no
 * preparation and come from all of them.
 */
export const searchEverything = async (query: string, subjectId?: number | null, limit = 6) => {
  const params: Record<string, string | number> = { q: query, limit };
  if (subjectId) params.subject_id = subjectId;
  const res = await api.get<SearchResponse>('/search', { params });
  return res.data;
};

export const getProfile = async () => {
  const res = await api.get<Profile>('/profile');
  return res.data;
};

export const updateProfile = async (update: ProfileUpdate) => {
  const res = await api.put<Profile>('/profile', update);
  return res.data;
};
