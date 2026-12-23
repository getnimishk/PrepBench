// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import type {
  Role, RoleCreate, RoleDiagnostic, RoleDiagnosticItem, RoleRequirementIn, RoleSummary,
} from '../../types/role';
import { api } from './client';

// ==================== Roles (jobs from a job description) ====================

export const getRoles = async (includeArchived = false) => {
  const res = await api.get<RoleSummary[]>('/roles', { params: includeArchived ? { include_archived: true } : undefined });
  return res.data;
};

export const getRole = async (roleId: number) => {
  const res = await api.get<Role>(`/roles/${roleId}`);
  return res.data;
};

/** A role with the requirements -- and Skill links -- the learner confirmed. */
export const createRole = async (body: RoleCreate) => {
  const res = await api.post<Role>('/roles', body);
  return res.data;
};

/** The role, its requirements and its diagnostics. Preparations are untouched. */
export const deleteRole = async (roleId: number) => {
  await api.delete(`/roles/${roleId}`);
};

export const replaceRoleRequirements = async (roleId: number, requirements: RoleRequirementIn[]) => {
  const res = await api.put<Role>(`/roles/${roleId}/requirements`, { requirements });
  return res.data;
};

/** Every attempt, oldest first: the first is "before", the latest "after". */
export const getRoleDiagnostics = async (roleId: number) => {
  const res = await api.get<RoleDiagnostic[]>(`/roles/${roleId}/diagnostics`);
  return res.data;
};

/** A retake must send the first attempt's questions, in its lens; the server refuses otherwise. */
export const addRoleDiagnostic = async (roleId: number, body: { lens: RoleDiagnostic['lens']; items: RoleDiagnosticItem[] }) => {
  const res = await api.post<RoleDiagnostic>(`/roles/${roleId}/diagnostics`, body);
  return res.data;
};
