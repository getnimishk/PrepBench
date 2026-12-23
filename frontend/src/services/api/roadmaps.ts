// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { scopeParams, type ContextRef, type Scope } from '../scope';
import {
  RoadmapSummary, RoadmapDetail, RoadmapSchedule, RoadmapCreateRequest, RoadmapUpdateRequest,
  RoadmapPlanRequest, RoadmapTopic, RoadmapTopicUpdateRequest, TopicProgressUpdateRequest, RoadmapEnrolment,
  RoadmapAssociation, RoadmapPlanDates, RoadmapResource, RoadmapResourcePurpose, CurriculumDeletePreview,
  ReferenceSheet, RoadmapImportPreview, RoadmapImportConfirm, RoadmapImportResult, TopicDemonstration,
  TopicDemonstrationResult, DemonstrationGrade, TopicGuide, TopicGuideDraftResult, TopicGuideSection,
  TopicGuideSectionWrite, TopicTitleRepairPreview, TopicTitleRepairResult, CourseLesson,
  CourseLessonRelabelPreview, CourseLessonRelabelResult,
} from '../../types/roadmap';
import { api } from './client';

export const getRoadmaps = async (includeArchived = false) => {
  const res = await api.get<RoadmapSummary[]>(`/roadmaps`, {
    params: { include_archived: includeArchived },
  });
  return res.data;
};

/**
 * The roadmaps a screen scoped to one preparation may show (Phase 7, WP 7.6): that
 * preparation's own, plus those that belong to no preparation. With none chosen, only
 * the unassigned ones -- never another preparation's.
 */
export const getScopedRoadmaps = async (subjectId: Scope, includeArchived = false, includeRetired = false) => {
  // With a preparation the server already answers with its own and those associated
  // with no preparation, each with `status_here` (Domains spec §6.2). Retired ones
  // (hidden, read-only, kept) only when asked for.
  const params = subjectId === null ? { unassigned: true } : scopeParams(subjectId);
  return (await api.get<RoadmapSummary[]>('/roadmaps', {
    params: { include_archived: includeArchived, ...(includeRetired ? { include_retired: true } : {}), ...params },
  })).data;
};

/**
 * The scope a roadmap request is asked in. Progress, schedules, reads, private
 * sections and demonstrations belong to one preparation's enrolment, so every
 * function that touches them takes the preparation as a required argument: null
 * means "no preparation" (a definition only), never "any".
 */
const scope = (subjectId: Scope): Record<string, number> => scopeParams(subjectId);

/**
 * Retired topics (Domains spec §6.6) are out of progress, schedules and "next topic"
 * everywhere, so every roadmap the client reads has them taken out of its phases and
 * kept apart in `retired_topics`, where only the screens that list them as retired look.
 */
export const withRetiredApart = (detail: RoadmapDetail): RoadmapDetail => ({
  ...detail,
  phases: detail.phases.map((phase) => ({ ...phase, topics: phase.topics.filter((t) => !t.retired_at) })),
  retired_topics: detail.phases.flatMap((phase) => phase.topics.filter((t) => t.retired_at)),
});

const workbookForm = (file: File, extra: Record<string, string> = {}) => {
  const form = new FormData();
  form.append('file', file);
  for (const [k, v] of Object.entries(extra)) form.append(k, v);
  return form;
};

/** Topics titled with a bare number, and the names the roadmap's workbook gives them. Changes nothing. */
export const previewTitleRepair = async (roadmapId: number, file: File) => {
  const res = await api.post<TopicTitleRepairPreview>(`/roadmaps/${roadmapId}/title-repair/preview`, workbookForm(file), {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return res.data;
};

/** Rename exactly the previewed topics; only titles change. Refused if the plan changed since the preview. */
export const applyTitleRepair = async (roadmapId: number, file: File, topicIds: number[], subjectId: Scope) => {
  const res = await api.post<TopicTitleRepairResult>(
    `/roadmaps/${roadmapId}/title-repair/apply`,
    workbookForm(file, { topic_ids: topicIds.join(',') }),
    { headers: { 'Content-Type': 'multipart/form-data' }, params: scope(subjectId) },
  );
  return res.data;
};

/** Which "Written by you" sections are, word for word, the course lessons given. Changes nothing. */
export const previewCourseLessons = async (roadmapId: number, lessons: CourseLesson[]) => {
  const res = await api.post<CourseLessonRelabelPreview>(`/roadmaps/${roadmapId}/guide/course-lessons/preview`, { lessons });
  return res.data;
};

/** Relabel the confirmed matches as course lessons; each is checked again, only their source changes. */
export const applyCourseLessons = async (
  roadmapId: number, lessons: CourseLesson[], sectionIds: number[], subjectId: Scope,
) => {
  const res = await api.post<CourseLessonRelabelResult>(`/roadmaps/${roadmapId}/guide/course-lessons/apply`, {
    lessons, section_ids: sectionIds,
  }, { params: scope(subjectId) });
  return res.data;
};

/** The roadmap as one preparation sees it: its progress, schedule and `status_here`. */
export const getRoadmap = async (roadmapId: number, subjectId: Scope) => {
  const res = await api.get<RoadmapDetail>(`/roadmaps/${roadmapId}`, { params: scope(subjectId) });
  return withRetiredApart(res.data);
};

/** One preparation's reference sheets, for the Study Library -- one request, no rows. */
export const getReferenceSheets = async (subjectId: number | ContextRef) => {
  const res = await api.get<ReferenceSheet[]>(`/roadmaps/reference-sheets`, {
    params: scopeParams(subjectId),
  });
  return res.data;
};

/** A plan sheet is the preparation's own; a reference sheet is shared with every one. */
export const updateRoadmapResource = async (
  roadmapId: number,
  resourceId: number,
  purpose: RoadmapResourcePurpose,
  subjectId: Scope,
) => {
  const res = await api.patch<RoadmapResource>(`/roadmaps/${roadmapId}/resources/${resourceId}`, { purpose }, {
    params: scope(subjectId),
  });
  return res.data;
};

export const createRoadmap = async (data: RoadmapCreateRequest) => {
  const res = await api.post<RoadmapDetail>(`/roadmaps`, data);
  return withRetiredApart(res.data);
};

/** The definition's title and description, for everyone using it. */
export const updateRoadmap = async (roadmapId: number, data: RoadmapUpdateRequest, subjectId: Scope) => {
  const res = await api.put<RoadmapDetail>(`/roadmaps/${roadmapId}`, data, { params: scope(subjectId) });
  return withRetiredApart(res.data);
};

/** What deleting the roadmap would remove, preparation by preparation. Changes nothing. */
export const getRoadmapDeletePreview = async (roadmapId: number) =>
  (await api.get<CurriculumDeletePreview>(`/roadmaps/${roadmapId}/delete-preview`)).data;

/** Delete the roadmap. With work on it anywhere, only with its name typed (409 otherwise). */
export const deleteRoadmap = async (roadmapId: number, subjectId: Scope, confirmName?: string) => {
  await api.delete(`/roadmaps/${roadmapId}`, {
    params: { ...scope(subjectId), ...(confirmName ? { confirm_name: confirmName } : {}) },
  });
};

/** Hide the roadmap from every active view, read-only, keeping all its work. */
export const retireRoadmap = async (roadmapId: number, subjectId: Scope) =>
  withRetiredApart((await api.post<RoadmapDetail>(`/roadmaps/${roadmapId}/retire`, undefined, {
    params: scope(subjectId),
  })).data);

/** Bring a retired roadmap back with everything it had. */
export const restoreRoadmap = async (roadmapId: number, subjectId: Scope) =>
  withRetiredApart((await api.post<RoadmapDetail>(`/roadmaps/${roadmapId}/restore`, undefined, {
    params: scope(subjectId),
  })).data);

/** Take a topic out of progress, schedules and "next topic" everywhere, keeping its work. */
export const retireRoadmapTopic = async (roadmapId: number, topicId: number, subjectId: Scope) =>
  (await api.post<RoadmapTopic>(`/roadmaps/${roadmapId}/topics/${topicId}/retire`, undefined, {
    params: scope(subjectId),
  })).data;

/** Bring a retired topic back with everything it had. */
export const restoreRoadmapTopic = async (roadmapId: number, topicId: number, subjectId: Scope) =>
  (await api.post<RoadmapTopic>(`/roadmaps/${roadmapId}/topics/${topicId}/restore`, undefined, {
    params: scope(subjectId),
  })).data;

/** Make the roadmap available in a preparation. */
export const associateRoadmap = async (roadmapId: number, subjectId: Scope) =>
  (await api.post<RoadmapAssociation>(`/roadmaps/${roadmapId}/associations`, undefined, {
    params: scope(subjectId),
  })).data;

/** Take it out of a preparation's list. Refused while the preparation has an enrolment on it. */
export const unassociateRoadmap = async (roadmapId: number, subjectId: Scope) => {
  await api.delete(`/roadmaps/${roadmapId}/associations`, { params: scope(subjectId) });
};

/** Start here: a new enrolment, or the archived one restored with everything it had. */
export const startRoadmap = async (roadmapId: number, subjectId: Scope) =>
  (await api.post<RoadmapEnrolment>(`/roadmaps/${roadmapId}/enrolments`, undefined, {
    params: scope(subjectId),
  })).data;

/** Stop (archive) a preparation's enrolment. Nothing on it is deleted. */
export const stopRoadmap = async (roadmapId: number, enrolmentId: number, subjectId: Scope) =>
  (await api.delete<RoadmapEnrolment>(`/roadmaps/${roadmapId}/enrolments/${enrolmentId}`, {
    params: scope(subjectId),
  })).data;

export const setRoadmapPlanDates = async (
  roadmapId: number, enrolmentId: number, dates: RoadmapPlanDates, subjectId: Scope,
) => (await api.put<RoadmapEnrolment>(`/roadmaps/${roadmapId}/enrolments/${enrolmentId}/plan-dates`, dates, {
  params: scope(subjectId),
})).data;

/** One enrolment's schedule. */
export const getRoadmapSchedule = async (roadmapId: number, enrolmentId: number, subjectId: Scope) => {
  const res = await api.get<RoadmapSchedule>(`/roadmaps/${roadmapId}/enrolments/${enrolmentId}/schedule`, {
    params: scope(subjectId),
  });
  return res.data;
};

/**
 * The schedule a start date and weekly budget would give, without saving them.
 *
 * The plan editor's preview. The server projects it with the same calculation as
 * the saved schedule, so what the editor promises is what the roadmap then says.
 * A null value counts as not set.
 */
export const getDraftRoadmapSchedule = async (
  roadmapId: number,
  enrolmentId: number,
  subjectId: Scope,
  draft: { start_date: string | null; weekly_hours_budget: number | null },
) => {
  const params: Record<string, string | number | boolean> = { draft: true, ...scope(subjectId) };
  if (draft.start_date) params.start_date = draft.start_date;
  if (draft.weekly_hours_budget != null) params.weekly_hours_budget = draft.weekly_hours_budget;
  const res = await api.get<RoadmapSchedule>(`/roadmaps/${roadmapId}/enrolments/${enrolmentId}/schedule`, { params });
  return res.data;
};

/** Title and phases (the definition), and on `plan.enrolment_id` the start date and
 *  budget, in one write, or none of it. */
export const saveRoadmapPlan = async (roadmapId: number, plan: RoadmapPlanRequest, subjectId: Scope) => {
  const res = await api.put<RoadmapDetail>(`/roadmaps/${roadmapId}/plan`, plan, { params: scope(subjectId) });
  return withRetiredApart(res.data);
};

const enrolmentTopic = (roadmapId: number, enrolmentId: number, topicId: number) =>
  `/roadmaps/${roadmapId}/enrolments/${enrolmentId}/topics/${topicId}`;

/** Every demonstration of a topic in this enrolment, newest first. */
export const getTopicDemonstrations = async (
  roadmapId: number, enrolmentId: number, topicId: number, subjectId: Scope,
) => {
  const res = await api.get<TopicDemonstration[]>(`${enrolmentTopic(roadmapId, enrolmentId, topicId)}/demonstrations`, {
    params: scope(subjectId),
  });
  return res.data;
};

/**
 * Demonstrate a topic against its success criterion -- the only way a topic
 * becomes completed. "yes" completes it; "partial" and "not_yet" leave it in
 * progress, and "not_yet" on a completed topic moves it back.
 */
export const demonstrateTopic = async (
  roadmapId: number,
  enrolmentId: number,
  topicId: number,
  responseText: string,
  selfGrade: DemonstrationGrade,
  subjectId: Scope,
) => {
  const res = await api.post<TopicDemonstrationResult>(
    `${enrolmentTopic(roadmapId, enrolmentId, topicId)}/demonstrations`,
    { response_text: responseText, self_grade: selfGrade },
    { params: scope(subjectId) },
  );
  return res.data;
};

// PATCH, not PUT -- callers send one field (usually just `status`), and a
// full-representation contract would make them round-trip the whole topic and
// risk clobbering evidence_notes.
/** One enrolment's progress on a topic. Completion comes only from a demonstration. */
export const updateTopicProgress = async (
  roadmapId: number, enrolmentId: number, topicId: number, data: TopicProgressUpdateRequest, subjectId: Scope,
) => (await api.patch<RoadmapTopic>(enrolmentTopic(roadmapId, enrolmentId, topicId), data, {
  params: scope(subjectId),
})).data;

const guideBase = (roadmapId: number, topicId: number) =>
  `/roadmaps/${roadmapId}/topics/${topicId}/guide`;

/** The topic's guide as one preparation sees it: shared sections, its private ones, its reads. */
export const getTopicGuide = async (roadmapId: number, topicId: number, subjectId: Scope) =>
  (await api.get<TopicGuide>(guideBase(roadmapId, topicId), { params: scope(subjectId) })).data;

/** Ask the configured AI to draft sections. Never throws for "no AI" or an
 *  unusable answer -- those come back as a status, with nothing saved. The AI
 *  call can take a while, so the timeout is generous. */
export const draftTopicGuide = async (roadmapId: number, topicId: number, subjectId: Scope) =>
  (await api.post<TopicGuideDraftResult>(`${guideBase(roadmapId, topicId)}/draft`, undefined, {
    timeout: 120000, params: scope(subjectId),
  })).data;

export const addTopicGuideSection = async (
  roadmapId: number, topicId: number, data: TopicGuideSectionWrite, subjectId: Scope,
) => (await api.post<TopicGuideSection>(`${guideBase(roadmapId, topicId)}/sections`, data, {
  params: scope(subjectId),
})).data;

export const updateTopicGuideSection = async (
  roadmapId: number, topicId: number, sectionId: number, data: TopicGuideSectionWrite, subjectId: Scope,
) => (await api.put<TopicGuideSection>(`${guideBase(roadmapId, topicId)}/sections/${sectionId}`, data, {
  params: scope(subjectId),
})).data;

export const deleteTopicGuideSection = async (
  roadmapId: number, topicId: number, sectionId: number, subjectId: Scope,
) => {
  await api.delete(`${guideBase(roadmapId, topicId)}/sections/${sectionId}`, { params: scope(subjectId) });
};

/** Share a private section: it becomes the definition's, seen by every preparation. */
export const shareTopicGuideSection = async (
  roadmapId: number, topicId: number, sectionId: number, subjectId: Scope,
) => (await api.post<TopicGuideSection>(`${guideBase(roadmapId, topicId)}/sections/${sectionId}/share`, undefined, {
  params: scope(subjectId),
})).data;

/** Mark a section read (or not) in one enrolment. */
export const setTopicGuideSectionRead = async (
  roadmapId: number, enrolmentId: number, sectionId: number, read: boolean, subjectId: Scope,
) => (await api.put<TopicGuideSection>(
  `/roadmaps/${roadmapId}/enrolments/${enrolmentId}/sections/${sectionId}/read`, undefined,
  { params: { read, ...scope(subjectId) } },
)).data;

/** The topic's shared fields; the response carries the asking preparation's progress. */
export const updateRoadmapTopic = async (
  roadmapId: number,
  topicId: number,
  data: RoadmapTopicUpdateRequest,
  subjectId: Scope,
) => {
  const res = await api.patch<RoadmapTopic>(`/roadmaps/${roadmapId}/topics/${topicId}`, data, {
    params: scope(subjectId),
  });
  return res.data;
};

export const validateRoadmapImport = async (file: File) => {
  const formData = new FormData();
  formData.append('file', file);
  const res = await api.post<RoadmapImportPreview>(`/roadmaps/import/validate`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 30000,
  });
  return res.data;
};

export const confirmRoadmapImport = async (data: RoadmapImportConfirm) => {
  const res = await api.post<RoadmapImportResult>(`/roadmaps/import/confirm`, data, {
    timeout: 30000,
  });
  return res.data;
};
