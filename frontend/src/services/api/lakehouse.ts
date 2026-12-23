// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import type {
  CriteriaFeedbackResponse, EngineStatus, JournalEntry, JournalEntryIn, LabOperation, LabOperationResult,
  LabPackDetail, LabPackSummary, LabResetResult, SourceIndexRow,
} from '../../types/lakehouse';
import { api } from './client';

const LAKEHOUSE = '/lab/lakehouse';

/** Whether the optional Delta engine is installed. Never an error. */
export const getLakehouseEngine = async () => {
  const res = await api.get<EngineStatus>(`${LAKEHOUSE}/engine`);
  return res.data;
};

export const getLakehousePacks = async () => {
  const res = await api.get<LabPackSummary[]>(`${LAKEHOUSE}/packs`);
  return res.data;
};

/** Every source row of a table: id, when it changed, whether it is deleted, which batch it arrives in. */
export const getLakehouseSourceIndex = async (packId: string, table: string) => {
  const res = await api.get<SourceIndexRow[]>(`${LAKEHOUSE}/packs/${encodeURIComponent(packId)}/source-index`, { params: { table } });
  return res.data;
};

export const getLakehousePack = async (packId: string) => {
  const res = await api.get<LabPackDetail>(`${LAKEHOUSE}/packs/${encodeURIComponent(packId)}`);
  return res.data;
};

/**
 * One allow-listed operation on the real engine. The server answers 200 with
 * `ok: false` and the engine's own error for an expected failure; a missing
 * engine is a 503 whose detail carries the install command.
 */
export const runLakehouseOperation = async (op: LabOperation) => {
  const res = await api.post<LabOperationResult>(`${LAKEHOUSE}/ops`, op);
  return res.data;
};

export const resetLakehousePack = async (packId: string) => {
  const res = await api.post<LabResetResult>(`${LAKEHOUSE}/packs/${encodeURIComponent(packId)}/reset`);
  return res.data;
};

export const getLakehouseJournal = async (packId?: string) => {
  const res = await api.get<JournalEntry[]>(`${LAKEHOUSE}/journal`, packId ? { params: { pack_id: packId } } : undefined);
  return res.data;
};

/** A simulation station's journal entry. The server refuses one claiming to be a real-engine run. */
export const addLakehouseJournalEntry = async (entry: JournalEntryIn) => {
  const res = await api.post<JournalEntry>(`${LAKEHOUSE}/journal`, entry);
  return res.data;
};

export const deleteLakehouseJournalEntry = async (entryUid: string) => {
  await api.delete(`${LAKEHOUSE}/journal/${encodeURIComponent(entryUid)}`);
};

/** A file the server renders, as text, for the page to offer as a download. */
const getLakehouseText = async (path: string, params?: Record<string, string>) => {
  const res = await api.get<string>(`${LAKEHOUSE}${path}`, { params, responseType: 'text', transformResponse: (d) => d });
  return res.data;
};

export const getLakehouseJournalMarkdown = (packId?: string) =>
  getLakehouseText('/journal/export.md', packId ? { pack_id: packId } : undefined);

export const getLakehouseNotebook = (packId: string) =>
  getLakehouseText(`/packs/${encodeURIComponent(packId)}/notebook`, { station: 'c' });

/** AI feedback on acceptance criteria (P1-6). Advice only, never a grade or score. */
export const getLakehouseCriteriaFeedback = async (criteria: string) => {
  const res = await api.post<CriteriaFeedbackResponse>(`${LAKEHOUSE}/criteria/feedback`, { criteria });
  return res.data;
};
