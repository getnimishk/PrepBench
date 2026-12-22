// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

/**
 * Domain Home's input and model (Domain navigation Phase 3, plan §7.1). The model is
 * pure: `buildDomainHome(input, today, now)` reads nothing else, so every rule is a
 * unit test. Each read is `T | 'failed' | undefined` (undefined while loading): a
 * failed read marks its own part unknown and never invents a value.
 */
import type { ContentPackDetail, ContentPackSummary } from '../../types/contentPack';
import type { MockHistoryItem } from '../../types/exam';
import type { InterviewQuestion } from '../../types/interviewQuestion';
import type { WireLearningAttempt } from '../../types/learning';
import type { EvidenceResponse } from '../../types/portfolio';
import type { ReviewCounts } from '../../types/review';
import type { RoadmapDetail, RoadmapSummary } from '../../types/roadmap';
import type { ChapterRead, ExamSitting, LearningDomain, Subject, UnfinishedSession } from '../../types/subject';

export type Read<T> = T | 'failed' | undefined;

/** What one context (a preparation, or the Domain itself) has read. */
export interface ContextReads {
  roadmaps?: Read<RoadmapSummary[]>;
  /** Each active or chosen roadmap's detail, by roadmap id. */
  details?: Record<number, Read<RoadmapDetail>>;
  attempts?: Read<WireLearningAttempt[]>;
  /** The context's own evidence, levelled by the service (never re-derived). */
  evidence?: Read<EvidenceResponse>;
  /** Chapter marks by `pack@version`, for each guide this context pins. */
  chapterReads?: Record<string, Read<ChapterRead[]>>;
  /** Its saved interview questions; Recent lists the Say-it answers among them. */
  sayIt?: Read<InterviewQuestion[]>;
}

export interface MemberReads extends ContextReads {
  reviewCounts?: Read<ReviewCounts>;
  mocks?: Read<MockHistoryItem[]>;
  sittings?: Read<ExamSitting[]>;
  unfinished?: Read<UnfinishedSession[]>;
}

/** A preparation as Domain Home names it: from the provider's list, any Domain. */
export interface KnownPreparation {
  id: number;
  name: string;
  is_archived: boolean;
  learning_domain_id?: number | null;
}

export interface DomainHomeInput {
  domain: LearningDomain;
  /** The active preparations, in the Domain's order. */
  members: Subject[];
  /** Archived members: only for the all-archived line (D3). */
  archivedMembers: { id: number; name: string }[];
  reads: Record<number, MemberReads>;
  domainReads: ContextReads;
  /** Every preparation the provider knows, to name an uncertain session's possible owners. */
  preparations: KnownPreparation[];
  /** Pack content by `pack@version`, for a scenario's check count. */
  packDetails: Record<string, Read<ContentPackDetail>>;
  catalogue?: Read<ContentPackSummary[]>;
}

/** Where an action goes: the component turns it into a link through `usePrepLink()`.
 *  `prepId` null is the Domain's own (or, for an uncertain session, no one's). */
export interface Target {
  to: string;
  prepId: number | null;
}

export interface Action extends Target {
  label: string;
  /** A session's action: the component revalidates a timed one's time before it navigates. */
  session?: { id: number; timed: boolean; timedOut: boolean; title: string };
}

export type StepKind = 'domain-roadmap' | 'skill' | 'certification';

export interface Step {
  kind: StepKind;
  /** The preparation's id, or the Domain's for its own roadmap. */
  id: number;
  name: string;
  action: Action | null;
  /** The unfinished item the action resumes, shared with Pick up here's keys. */
  actionKey: string | null;
  /** Lines under the action: a pass, the baseline note, a timed-out warning, what couldn't be read. */
  lines: string[];
  /** The first certification with no current recorded pass. */
  youAreHere: boolean;
}

export type PickUpKind = 'topic' | 'session' | 'lab-run' | 'lakehouse' | 'scenario';

export interface PickUpItem extends Target {
  key: string;
  kind: PickUpKind;
  title: string;
  /** The preparation's name, the Domain's, or null when the owner is unclear. */
  owner: string | null;
  /** `Resume topic`, `Continue`, `Submit saved answers` or `Open…`. */
  actionLabel: string;
  /** When it was started (server time), for ordering and `Started <date>`. */
  since: string | null;
  lines: string[];
  /** Set on a session. `uncertain`: the possible preparations, named. */
  session?: {
    id: number; timed: boolean; timedOut: boolean; kind: 'mock' | 'drill'; uncertain: boolean; answered: number;
  };
}

/** The header's counts (D15). `roadmaps` is null while a roadmaps read is unknown. */
export interface HeaderCounts {
  preparations: number;
  guides: number;
  roadmaps: number | null;
}

/** A guide in effect: the Domain's pin (`owner` null) or a skill's own. */
export interface StudyItem extends Target {
  key: string;
  packId: string;
  title: string;
  version: number;
  owner: string | null;
  chapters: number;
  /** Chapters marked read in the pinned version; null while unknown. */
  read: number | null;
  scenarios: number;
  preview: (Target & { label: string }) | null;
}

export interface Gap extends Target {
  level: 'Needed' | 'Optional';
  text: string;
}

export interface ProvenItem extends Target {
  key: string;
  title: string;
  demonstrates: string | null;
  level: 'demonstrated' | 'evidenced';
  owner: string;
  at: string | null;
  assessedBy: string;
}

export type RecentKind = 'mock' | 'topic-started' | 'topic-demonstrated' | 'check' | 'say-it' | 'lab-run' | 'sitting';

export interface RecentItem {
  key: string;
  kind: RecentKind;
  title: string;
  owner: string;
  at: string;
  /** null: shown on this page (a sitting). */
  to: string | null;
  prepId: number | null;
}

export interface PathChecklist {
  items: (Target & { label: string })[];
  archived: (Target & { label: string }) | null;
}

export interface StudyChecklist extends Target {
  /** PrepBench's built-in guides, or whether the catalogue is still loading or failed. */
  guides: (Target & { packId: string; title: string })[] | 'loading' | 'failed';
  note: string;
}

export interface DomainHomeModel {
  header: HeaderCounts;
  steps: Step[];
  pickUp: PickUpItem[];
  /** Whose unfinished work couldn't be read, so Pick up here may be missing some. */
  pickUpUnknown: string[];
  study: StudyItem[];
  gaps: Gap[];
  /** Top five, strongest then newest (D10). */
  proven: ProvenItem[];
  /** Whose evidence couldn't be read, so Proven may be missing some. */
  provenUnknown: string[];
  /** One link per owner: the Domain, then each active preparation. */
  allEvidence: (Target & { label: string })[];
  /** Newest ten. */
  recent: RecentItem[];
  /** Whose recent work couldn't all be read, so Recent may be missing some. */
  recentUnknown: string[];
  /** Set when the Domain has no active preparation. */
  pathChecklist: PathChecklist | null;
  /** Set when no guide is in effect and no roadmap is in use (D8). */
  studyChecklist: StudyChecklist | null;
}
