// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import {
  LLMProfile, LLMProvider, LLMProviderCreate, LLMProviderUpdate, LLMVerifyResult, LLMTaskBinding,
  LLMModelList, DetectedRunner, SystemInfo, LocalModelOption, RunnerInfo, LauncherRequest, LauncherScript,
  CatalogRefreshResponse,
} from '../../types/llm';
import { api } from './client';

export const getLLMProfiles = async () => {
  const res = await api.get<LLMProfile[]>(`/llm/profiles`);
  return res.data;
};

export const getLLMProviders = async () => {
  const res = await api.get<LLMProvider[]>(`/llm/providers`);
  return res.data;
};

export const createLLMProvider = async (data: LLMProviderCreate) => {
  const res = await api.post<LLMProvider>(`/llm/providers`, data);
  return res.data;
};

export const updateLLMProvider = async (id: number, data: LLMProviderUpdate) => {
  const res = await api.patch<LLMProvider>(`/llm/providers/${id}`, data);
  return res.data;
};

export const deleteLLMProvider = async (id: number) => {
  const res = await api.delete<{ status: string; deleted_id: number }>(`/llm/providers/${id}`);
  return res.data;
};

export const verifyLLMProvider = async (id: number) => {
  const res = await api.post<LLMVerifyResult>(`/llm/providers/${id}/verify`);
  return res.data;
};

export const getLLMProviderModels = async (id: number) => {
  const res = await api.get<LLMModelList>(`/llm/providers/${id}/models`);
  return res.data;
};

export const getLLMTasks = async () => {
  const res = await api.get<LLMTaskBinding[]>(`/llm/tasks`);
  return res.data;
};

export const setLLMTaskBinding = async (
  task: string,
  data: { provider_id: number | null; model?: string | null }
) => {
  const res = await api.put<LLMTaskBinding>(`/llm/tasks/${task}`, data);
  return res.data;
};

export const detectLocalRunners = async () => {
  const res = await api.get<DetectedRunner[]>(`/llm/local/detect`);
  return res.data;
};

export const getSystemInfo = async () => {
  const res = await api.get<SystemInfo>(`/llm/system-info`);
  return res.data;
};

export const getLocalModelOptions = async (ramGb?: number) => {
  const res = await api.get<LocalModelOption[]>(`/llm/local/models`, {
    params: ramGb != null ? { ram_gb: ramGb } : undefined,
  });
  return res.data;
};

export const refreshLocalModels = async () => {
  const res = await api.post<CatalogRefreshResponse>(`/llm/local/models/refresh`);
  return res.data;
};

export const getLocalRunners = async () => {
  const res = await api.get<RunnerInfo[]>(`/llm/local/runners`);
  return res.data;
};

export const buildLauncherScript = async (data: LauncherRequest) => {
  const res = await api.post<LauncherScript>(`/llm/local/launcher`, data);
  return res.data;
};
