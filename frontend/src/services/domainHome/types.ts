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
import type { WireLearningAttempt } from '../../types/learning';
import type { ReviewCounts } from '../../types/review';
import type { RoadmapDetail, RoadmapSummary } from '../../types/roadmap';
import type { ExamSitting, LearningDomain, Subject, UnfinishedSession } from '../../types/subject';

export type Read<T> = T | 'failed' | undefined;

/** What one context (a preparation, or the Domain itself) has read. */
export interface ContextReads {
  roadmaps?: Read<RoadmapSummary[]>;
  /** Each active or chosen roadmap's detail, by roadmap id. */
  details?: Record<number, Read<RoadmapDetail>>;
  attempts?: Read<WireLearningAttempt[]>;
}

export interface MemberReads extends ContextReads {
  reviewCounts?: Read<ReviewCounts>;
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

export interface DomainHomeModel {
  steps: Step[];
  pickUp: PickUpItem[];
  /** Whose unfinished work couldn't be read, so Pick up here may be missing some. */
  pickUpUnknown: string[];
}
