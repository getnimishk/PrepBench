// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import type { WireLearningAttempt } from '../../types/learning';
import { getLearningAttempts, patchLearningAttempt, startLearningAttempt } from '../api';
import { plainScope, scopeParams, type ContextRef } from '../scope';
import { isAttemptIdTaken } from '../apiError';
import type { AdfLabSlug } from './experiments';

/**
 * The ADF Behaviour Lab's learning attempts: the shared `learning_attempts` table, written only
 * through LearningService (POST / PATCH /learning/attempts). No table, store or ledger of its own.
 *
 * One graded stage is one attempt, because the server records `correct` (and `transfer`) once
 * per attempt: Predict, Reason, Apply and Retrieve each get their own row. Manipulate and Observe
 * are recorded on the Predict attempt (write-once, and only after its prediction is committed,
 * both enforced by the server); Explain is that attempt's `explanation_text`.
 *
 * A learner's run through one experiment ties its stage rows together by a deterministic
 * correlation in the existing columns:
 *
 *   attempt_uid           ab:<subjectId>:<track>:r<run>:<stage>     (the run is the prefix;
 *                         ab:d<domainId>:... for a Domain's run, Domains spec §6.9)
 *   scenario_fingerprint  adf-lab=<track>;run=<run>;model=<model>    (same for every stage)
 *   challenge_id          adf.lab.<track>.<stage>
 *   concept_id            adf.lab.<slug>
 *
 * A track is the experiment's slug, or slug.mode for an experiment with fault modes (Fault
 * Tolerance runs its dependency and bad-row modes as two tracks of the one experiment):
 * "watermark", "fault-tolerance.dependency", "fault-tolerance.bad-rows".
 *
 * A finished run cannot be reopened -- its predictions are on the record -- so "start again"
 * is the next run number, never an edit.
 *
 * Every write names the preparation (the server reaches only that preparation's attempts), and
 * a run whose ids a deleted preparation's attempts already hold is skipped -- see openPredict.
 */

export const ADF_LAB_PREFIX = 'adf.lab.';

export const STAGE_ATTEMPTS = ['predict', 'reason', 'apply', 'retrieve'] as const;
export type StageAttempt = typeof STAGE_ATTEMPTS[number];

/**
 * How one lab names its attempts. The ADF Behaviour Lab's ids are fixed by the runs already
 * saved under them; the Kafka Lab has its own (services/kafkaLab/lab.ts), so the two never meet.
 * Every helper below takes the lab's ids and defaults to the ADF lab's, as it always was.
 */
export interface LabIds {
  /** attempt_uid prefix: `<uid>:<subject>:<track>:r<run>:<stage>`. */
  uid: string;
  /** challenge_id and concept_id prefix, ending in a dot. */
  challenge: string;
  /** scenario_fingerprint key: `<fingerprint>=<track>;run=<run>;model=<model>`. */
  fingerprint: string;
}

export const ADF_LAB_IDS: LabIds = { uid: 'ab', challenge: ADF_LAB_PREFIX, fingerprint: 'adf-lab' };

/** An experiment's slug, or slug.mode for one of its fault modes. */
export type Track = AdfLabSlug | `${AdfLabSlug}.${string}` | string;

export interface RunKey {
  /** The Track's id -- or, with `context: 'domain'`, the Domain's. */
  subjectId: number;
  /** Whose run it is: a Track (the default) or a Domain (Domains spec §6.9). */
  context?: 'track' | 'domain';
  track: Track;
  run: number;
}

/** Who a lab's work belongs to: a Track's id (as every older caller passes it), or a context. */
export type LabScope = number | ContextRef;

export const labRef = (scope: LabScope): ContextRef =>
  (typeof scope === 'number' ? { kind: 'track', id: scope } : scope);

const keyRef = (k: Pick<RunKey, 'subjectId' | 'context'>): ContextRef =>
  ({ kind: k.context === 'domain' ? 'domain' : 'track', id: k.subjectId });

const sameContext = (k: Pick<RunKey, 'subjectId' | 'context'>, ref: ContextRef) =>
  k.subjectId === ref.id && (k.context ?? 'track') === ref.kind;

/** The context part of an id: `6` for a Track, `d3` for a Domain. */
const segment = (k: Pick<RunKey, 'subjectId' | 'context'>) => (k.context === 'domain' ? `d${k.subjectId}` : `${k.subjectId}`);

export const slugOf = (track: Track): string => track.split('.')[0];
export const runPrefix = (k: RunKey, ids: LabIds = ADF_LAB_IDS) => `${ids.uid}:${segment(k)}:${k.track}:r${k.run}:`;
export const stageUid = (k: RunKey, stage: StageAttempt, ids: LabIds = ADF_LAB_IDS) => `${runPrefix(k, ids)}${stage}`;
export const stageChallenge = (track: Track, stage: StageAttempt, ids: LabIds = ADF_LAB_IDS) => `${ids.challenge}${track}.${stage}`;
export const runFingerprint = (k: RunKey, model: string, ids: LabIds = ADF_LAB_IDS) =>
  `${ids.fingerprint}=${k.track};run=${k.run};model=${model}`;

// The context segment widens from (\d+) to (d?\d+) for a Domain's runs (spec §6.9). Anchored on the
// lab's own prefix and a colon, so `dbl:` is never read as a Domain id, nor a Domain's scenario id
// (`d3:...`) as a lab run.
const uidPattern = (ids: LabIds) => new RegExp(`^${ids.uid}:(d?\\d+):([a-z][a-z.-]*):r(\\d+):([a-z]+)$`);

/** The run an attempt belongs to, read from its id. Null for anything that is not one of this lab's. */
export function parseStageUid(uid: string, ids: LabIds = ADF_LAB_IDS): (RunKey & { stage: StageAttempt }) | null {
  const m = uidPattern(ids).exec(uid);
  if (!m || !(STAGE_ATTEMPTS as readonly string[]).includes(m[4])) return null;
  const domain = m[1].startsWith('d');
  return {
    subjectId: Number(domain ? m[1].slice(1) : m[1]), ...(domain ? { context: 'domain' as const } : {}),
    track: m[2] as Track, run: Number(m[3]), stage: m[4] as StageAttempt,
  };
}

/** Is this attempt one of the lab's? Told apart by id, never by guessing. */
export const isLabAttempt = (a: Pick<WireLearningAttempt, 'challenge_id' | 'attempt_uid'>, ids: LabIds = ADF_LAB_IDS) =>
  a.challenge_id.startsWith(ids.challenge) && parseStageUid(a.attempt_uid, ids) !== null;
export const isAdfLabAttempt = (a: Pick<WireLearningAttempt, 'challenge_id' | 'attempt_uid'>) => isLabAttempt(a, ADF_LAB_IDS);

/** This preparation's attempts in one lab. Scoped by the server, and checked again here. */
export async function fetchLabAttempts(subjectId: LabScope, ids: LabIds = ADF_LAB_IDS): Promise<WireLearningAttempt[]> {
  const ref = labRef(subjectId);
  const all = await getLearningAttempts(scopeParams(ref));
  return all.filter((a) => {
    const parsed = parseStageUid(a.attempt_uid, ids);
    const owner = ref.kind === 'domain' ? a.learning_domain_id : a.subject_id;
    return isLabAttempt(a, ids) && owner === ref.id && parsed !== null && sameContext(parsed, ref);
  });
}
export const fetchAdfLabAttempts = (subjectId: number) => fetchLabAttempts(subjectId, ADF_LAB_IDS);

/** The latest run of one track that has any attempt; 1 when there is none yet. */
export function latestRun(attempts: WireLearningAttempt[], subjectId: LabScope, track: Track, ids: LabIds = ADF_LAB_IDS): number {
  const ref = labRef(subjectId);
  const runs = attempts
    .map((a) => parseStageUid(a.attempt_uid, ids))
    .filter((k): k is NonNullable<typeof k> => k !== null && sameContext(k, ref) && k.track === track)
    .map((k) => k.run);
  return runs.length ? Math.max(...runs) : 1;
}

/** One run's stage attempts, by stage. */
export function runAttempts(
  attempts: WireLearningAttempt[], k: RunKey, ids: LabIds = ADF_LAB_IDS,
): Partial<Record<StageAttempt, WireLearningAttempt>> {
  const out: Partial<Record<StageAttempt, WireLearningAttempt>> = {};
  for (const a of attempts) {
    const parsed = parseStageUid(a.attempt_uid, ids);
    if (parsed && sameContext(parsed, keyRef(k)) && parsed.track === k.track && parsed.run === k.run) out[parsed.stage] = a;
  }
  return out;
}

/** Open a stage's attempt, or reach the one already open. Idempotent on the id. */
export function openStage(k: RunKey, stage: StageAttempt, model: string, ids: LabIds = ADF_LAB_IDS): Promise<WireLearningAttempt> {
  return startLearningAttempt({
    attempt_uid: stageUid(k, stage, ids),
    challenge_id: stageChallenge(k.track, stage, ids),
    concept_id: `${ids.challenge}${slugOf(k.track)}`,
    scenario_fingerprint: runFingerprint(k, model, ids),
    mode: stage === 'retrieve' ? 'retrieval' : 'guided',
    hint_count: 0,
    ...scopeParams(keyRef(k)),
  });
}

/** Runs tried before giving up; a real install never needs more than one or two. */
const MAX_RUN_STEPS = 20;

/**
 * Open the Predict attempt that starts a run, at this run or the first free one after it.
 *
 * The ids name the preparation's id, and SQLite gives a deleted preparation's id out again: its
 * attempts stay (subject_id NULL) under the same ids, and the server refuses to open them for this
 * preparation (409). Then the run is taken -- step to the next. A run whose Predict is free has
 * none of its other stages taken either, because every run opens Predict first.
 */
export async function openPredict(
  k: RunKey, model: string, ids: LabIds = ADF_LAB_IDS,
): Promise<{ run: number; attempt: WireLearningAttempt }> {
  for (let run = k.run; run < k.run + MAX_RUN_STEPS; run += 1) {
    try {
      return { run, attempt: await openStage({ ...k, run }, 'predict', model, ids) };
    } catch (err) {
      if (!isAttemptIdTaken(err)) throw err;
    }
  }
  throw new Error('Could not start a new run of this experiment. Reload the page and try again.');
}

/** Commit the Predict stage's prediction. The server refuses a second, different one. */
export function commitPrediction(subjectId: LabScope, uid: string, prediction: string): Promise<WireLearningAttempt> {
  return patchLearningAttempt(uid, { prediction }, plainScope(subjectId));
}

/** A lever change, from the scenario's setting to the learner's. Values are the model's own. */
export type LeverChange = Record<string, { from: string | number | null; to: string | number | null }>;

/**
 * Record what the learner changed and what the model then showed, and close the Predict
 * attempt with whether its committed prediction matched the model. One request: the server
 * refuses the record before the commit, and keeps each field write-once.
 */
export function recordObservation(
  subjectId: LabScope, uid: string, manipulation: LeverChange, observed: Record<string, unknown>, correct: boolean,
): Promise<WireLearningAttempt> {
  return patchLearningAttempt(
    uid, { manipulation, observed: { ...observed, source: 'simulation' }, completed: true, correct }, plainScope(subjectId),
  );
}

/**
 * Answer a stage that is chosen and graded at once (Reason, Apply, Retrieve): commit the
 * choice, record anything the model worked out for it, and close it with the grade.
 */
export function answerStage(subjectId: LabScope, uid: string, body: {
  prediction: string;
  correct: boolean;
  transfer?: boolean;
  mechanisms?: string[];
  manipulation?: LeverChange;
  observed?: Record<string, unknown>;
}): Promise<WireLearningAttempt> {
  return patchLearningAttempt(uid, {
    prediction: body.prediction,
    ...(body.mechanisms ? { explanation_mechanisms: body.mechanisms } : {}),
    ...(body.manipulation ? { manipulation: body.manipulation } : {}),
    ...(body.observed ? { observed: { ...body.observed, source: 'simulation' } } : {}),
    completed: true,
    correct: body.correct,
    ...(body.transfer !== undefined ? { transfer: body.transfer } : {}),
  }, plainScope(subjectId));
}

/** The learner's own explanation, on the Predict attempt. Their words; never graded. */
export function saveExplanation(subjectId: LabScope, uid: string, text: string): Promise<WireLearningAttempt> {
  return patchLearningAttempt(uid, { explanation_text: text }, plainScope(subjectId));
}
