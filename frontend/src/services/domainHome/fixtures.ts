// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

/** Test builders for Domain Home's model. Test code only: nothing in the app imports it. */
import type { WireLearningAttempt } from '../../types/learning';
import type { RoadmapDetail, RoadmapPhase, RoadmapSummary, RoadmapTopic, RoadmapTopicStatus } from '../../types/roadmap';
import type { ExamSitting, LearningDomain, Subject, UnfinishedSession } from '../../types/subject';
import type { DomainHomeInput, MemberReads } from './types';

export const TODAY = '2026-12-17';
/** 12:00 UTC on TODAY. */
export const NOW = Date.parse('2026-12-17T12:00:00Z');
/** A naive-UTC server timestamp `seconds` before NOW. */
export const ago = (seconds: number) => new Date(NOW - seconds * 1000).toISOString().replace('Z', '').slice(0, 19);
export const DAY = 86_400;

export function domain(over: Partial<LearningDomain> = {}): LearningDomain {
  return {
    id: 50, name: 'Databricks', description: null, display_order: 100, created_at: '2026-12-01T00:00:00',
    deleted_at: null, tracks: [], pack_count: 0, roadmap_count: 0, content_packs: [], saved_answer_count: 0, ...over,
  };
}

export function skill(id: number, name: string, over: Partial<Subject> = {}): Subject {
  return {
    id, name, slug: name.toLowerCase().replace(/\s+/g, '-'), kind: 'skill', is_archived: false, display_order: 100,
    has_exam_profile: false, question_count: 0, learning_domain_id: 50, content_packs: [],
    readiness: { state: 'needs_evaluation', mock_count: 0, recent_scores: [], is_stale: false, domains: [], blockers: [] },
    ...over,
  } as Subject;
}

export function cert(id: number, name: string, over: Partial<Subject> = {}): Subject {
  return skill(id, name, {
    kind: 'certification', certification: name, has_exam_profile: true, question_count: 200, pass_mark: 85,
    ...over,
    readiness: {
      state: 'developing', mock_count: 2, recent_scores: [60, 70], is_stale: false, domains: [], blockers: [],
      ...(over.readiness ?? {}),
    },
  });
}

let topicId = 1000;
export function topic(title: string, status: RoadmapTopicStatus = 'not_started', over: Partial<RoadmapTopic> = {}): RoadmapTopic {
  topicId += 1;
  return {
    id: topicId, roadmap_id: 0, phase_id: 0, order_index: topicId, title, status, progress_percentage: 0,
    started_at: status === 'in_progress' ? ago(2 * DAY) : null, completed_at: null, ...over,
  } as RoadmapTopic;
}

/** A roadmap summary and its detail, with one phase holding `topics`. */
export function roadmap(
  id: number, title: string, topics: RoadmapTopic[], over: Partial<RoadmapSummary> = {},
): { summary: RoadmapSummary; detail: RoadmapDetail } {
  const placed = topics.map((t, i) => ({ ...t, roadmap_id: id, phase_id: id * 10, order_index: i }));
  const count = (s: RoadmapTopicStatus) => placed.filter((t) => t.status === s).length;
  const summary: RoadmapSummary = {
    id, title, status_here: 'active', enrolment_id: id * 100, associated_subject_ids: [],
    updated_at: '2026-12-10T00:00:00',
    progress: {
      total_topics: placed.length, not_started_count: count('not_started'), in_progress_count: count('in_progress'),
      completed_count: count('completed'), skipped_count: count('skipped'), completion_percentage: null,
      hours_percentage: null, total_estimated_hours: null, completed_estimated_hours: null,
    },
    ...over,
  } as RoadmapSummary;
  const phase: RoadmapPhase = { id: id * 10, roadmap_id: id, name: 'Phase 1', order_index: 0, topics: placed };
  return { summary, detail: { ...summary, phases: [phase], resources: [], sheets: [] } as RoadmapDetail };
}

/** Reads holding these roadmaps (summaries and details). */
export function withRoadmaps(...maps: { summary: RoadmapSummary; detail: RoadmapDetail }[]): Pick<MemberReads, 'roadmaps' | 'details'> {
  return {
    roadmaps: maps.map((m) => m.summary),
    details: Object.fromEntries(maps.map((m) => [m.summary.id, m.detail])),
  };
}

let sittingId = 1;
export function sitting(over: Partial<ExamSitting> = {}): ExamSitting {
  sittingId += 1;
  return {
    id: sittingId, subject_id: 0, sat_on: '2026-06-01', result: 'passed', valid_until: null, supersedes_id: null,
    note: null, created_at: '2026-06-01T10:00:00', effective: true, superseded_by_id: null, corrected_on: null, ...over,
  };
}

let sessionId = 7000;
export function session(subjectId: number | null, over: Partial<UnfinishedSession> = {}): UnfinishedSession {
  sessionId += 1;
  return {
    session_id: sessionId, subject_id: subjectId, ownership: 'recorded',
    possible_subject_ids: subjectId === null ? [] : [subjectId], title: `Mock ${sessionId}`, session_kind: 'mock',
    status: 'in_progress', answered: 5, total: 45, started_at: ago(3600), time_allowed_seconds: null,
    resumable: true, time_up: false, seconds_remaining: null, ...over,
  };
}

export function attempt(uid: string, over: Partial<WireLearningAttempt> = {}): WireLearningAttempt {
  return {
    attempt_uid: uid, subject_id: null, learning_domain_id: null, challenge_id: 'x', concept_id: 'x',
    scenario_fingerprint: 'x', mode: 'guided', started_at: ago(DAY), committed_at: null, completed_at: null,
    hint_count: 0, ...over,
  } as WireLearningAttempt;
}

/** Reads that have all loaded and say "nothing": no roadmap, no session, no sitting, nothing due. */
export const emptyReads = (): MemberReads => ({
  roadmaps: [], details: {}, attempts: [], reviewCounts: { unreviewed: 0, spaced_due: 0 }, sittings: [], unfinished: [],
});

export function input(over: Partial<DomainHomeInput> & { members: Subject[] }): DomainHomeInput {
  const reads: DomainHomeInput['reads'] = {};
  for (const m of over.members) reads[m.id] = { ...emptyReads(), ...(over.reads?.[m.id] ?? {}) };
  return {
    domain: domain(),
    archivedMembers: [],
    domainReads: { roadmaps: [], details: {}, attempts: [] },
    preparations: over.members.map((m) => ({ id: m.id, name: m.name, is_archived: false, learning_domain_id: 50 })),
    packDetails: {},
    ...over,
    reads,
  };
}
