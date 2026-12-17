// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

/**
 * Domain Home's model (Domain navigation Phase 3, plan §7.1): one next action per
 * preparation ("Your path"), and everything else unfinished under Pick up here.
 *
 * Pure: it reads only its input, `today` (the learner's local date) and `now` (epoch
 * ms), so `now` is the only thing that turns a session timed out. Nothing is added
 * up across preparations: each step and item is one preparation's (or the Domain's
 * own), and a read that failed or is loading says so rather than inventing a value
 * or falling to a lower rung.
 *
 * Every unfinished item appears exactly once, as a step's action (`actionKey`) or
 * under Pick up here (`key`): a test enumerates them.
 */
import { ADF_LAB } from '../adfLab/lab';
import { parseStageUid, runPrefix, slugOf, type LabIds } from '../adfLab/attempts';
import { DATABRICKS_LAB } from '../databricksLab/lab';
import { answersWord } from '../examOutbox';
import { serverTimeMs } from '../examClock';
import { KAFKA_LAB } from '../kafkaLab/lab';
import { chooseRoadmap } from '../roadmapChoice';
import { nextRoadmapTopic } from '../roadmapNext';
import { currentPass, expiredPass } from '../sittings';
import { timedOut } from './clock';
import type { LabSpec } from '../adfLab/lab';
import type { WireLearningAttempt } from '../../types/learning';
import type { RoadmapDetail, RoadmapPhase, RoadmapSummary } from '../../types/roadmap';
import type { Subject, UnfinishedSession } from '../../types/subject';
import type {
  Action, ContextReads, DomainHomeInput, DomainHomeModel, MemberReads, PickUpItem, Read, Step,
} from './types';

const LABS: LabSpec[] = [ADF_LAB, KAFKA_LAB, DATABRICKS_LAB];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** `YYYY-MM-DD` as `2 Mar 2026`, the same in every locale. */
export function dayLabel(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** A server time's date in the learner's own day, as `dayLabel` writes it. */
function localDayLabel(iso: string): string {
  const at = new Date(serverTimeMs(iso));
  return `${at.getDate()} ${MONTHS[at.getMonth()]} ${at.getFullYear()}`;
}

const known = <T>(read: Read<T>): read is T => read !== undefined && read !== 'failed';

/** What could not be read, worded for a step's line. */
const unknownLine = (read: Read<unknown>, what: string) => (read === 'failed'
  ? `Couldn't read ${what}, so its next step isn't shown.`
  : `Reading ${what}…`);

/** Who owns a piece of work: a preparation (`s<id>`) or the Domain (`d<id>`). */
interface Owner {
  code: string;
  name: string;
  prepId: number | null;
  ref: { kind: 'track' | 'domain'; id: number };
}

const sessionKey = (s: UnfinishedSession) => `session:${s.session_id}`;
const topicKey = (o: Owner, enrolment: number | null | undefined, topicId: number) =>
  `topic:${o.code}:${enrolment ?? 0}:${topicId}`;

const timeUpParam = (s: UnfinishedSession) => (s.time_allowed_seconds ? '?timeUp=ask' : '');
const sessionTo = (s: UnfinishedSession) => `/exam/${s.session_id}${timeUpParam(s)}`;

/** A roadmap's topics, without retired ones: they leave every list (Domains phase B). */
function livePhases(detail: RoadmapDetail): RoadmapPhase[] {
  return detail.phases.map((p) => ({ ...p, topics: p.topics.filter((t) => !t.retired_at) }));
}

// ---- Your path -------------------------------------------------------------------------

interface RoadmapRule {
  action: Action | null;
  actionKey: string | null;
  lines: string[];
}

/** A skill's (or the Domain's own) next step, from the roadmap it works from. */
function roadmapRule(reads: ContextReads, owner: Owner): RoadmapRule {
  const what = 'its roadmaps';
  if (!known(reads.roadmaps)) return { action: null, actionKey: null, lines: [unknownLine(reads.roadmaps, what)] };
  const chosen = chooseRoadmap(reads.roadmaps, owner.ref.kind === 'domain' ? owner.ref : owner.ref.id);
  const link = (label: string, to: string): Action => ({ label, to, prepId: owner.prepId });
  if (!chosen || !chosen.linked) return { action: link('Start a roadmap', '/roadmaps'), actionKey: null, lines: [] };
  const { roadmap } = chosen;
  if (roadmap.status_here !== 'active') {
    return { action: link('Start a roadmap', `/roadmaps/${roadmap.id}`), actionKey: null, lines: [] };
  }
  const detail = reads.details?.[roadmap.id];
  if (!known(detail)) return { action: null, actionKey: null, lines: [unknownLine(detail, 'its roadmap')] };
  const next = nextRoadmapTopic(livePhases(detail));
  if (!next) return { action: null, actionKey: null, lines: ['Every topic is demonstrated or skipped.'] };
  const to = `/roadmaps/${roadmap.id}/topics/${next.topic.id}`;
  if (next.topic.status === 'in_progress') {
    return {
      action: link(`Resume: ${next.topic.title}`, to),
      actionKey: topicKey(owner, roadmap.enrolment_id, next.topic.id),
      lines: [],
    };
  }
  return { action: link(`Start: ${next.topic.title}`, to), actionKey: null, lines: [] };
}

const timedOutMockLine = (s: UnfinishedSession) =>
  `Time ran out. Opening it asks before it submits the ${answersWord(s.answered)} already saved on the server, `
  + 'and it counts as a mock.';

/** A certification's ladder (§7.1): the first rule that applies wins. */
function certificationRule(m: Subject, reads: MemberReads, today: string, now: number): RoadmapRule & { passed: boolean | null } {
  const link = (label: string, to: string): Action => ({ label, to, prepId: m.id });
  const stop = (read: Read<unknown>, what: string) =>
    ({ action: null, actionKey: null, lines: [unknownLine(read, what)], passed: null });

  if (!known(reads.sittings)) return stop(reads.sittings, 'its recorded sittings');
  const pass = currentPass(reads.sittings, today);
  if (pass) {
    const line = pass.valid_until
      ? `Passed ${dayLabel(pass.sat_on)} · valid to ${dayLabel(pass.valid_until)}`
      : `Passed ${dayLabel(pass.sat_on)}`;
    return { action: null, actionKey: null, lines: [line], passed: true };
  }
  const lines: string[] = [];
  const expired = expiredPass(reads.sittings, today);
  if (expired?.valid_until) lines.push(`Passed ${dayLabel(expired.sat_on)} · expired ${dayLabel(expired.valid_until)}`);
  const rung = (label: string, to: string, extra: string[] = [], actionKey: string | null = null) =>
    ({ action: link(label, to), actionKey, lines: [...lines, ...extra], passed: false });

  if (m.question_count === 0) return rung('Import its question bank', '/question-bank');
  if (!m.has_exam_profile) return rung('Add its exam format and pass mark', `/preparations/${m.id}/edit`);
  const halt = (read: Read<unknown>, what: string) =>
    ({ action: null, actionKey: null, lines: [...lines, unknownLine(read, what)], passed: false });
  if (!known(reads.unfinished)) return halt(reads.unfinished, 'its unfinished papers');
  const mock = reads.unfinished.find((s) => s.ownership !== 'uncertain' && s.session_kind === 'mock' && s.resumable);
  if (mock) {
    const action: Action = {
      ...link(timedOut(mock, now) ? 'Submit your timed-out mock' : 'Finish your mock', sessionTo(mock)),
      session: { id: mock.session_id, timed: !!mock.time_allowed_seconds, timedOut: timedOut(mock, now), title: mock.title },
    };
    return {
      action, actionKey: sessionKey(mock), lines: [...lines, ...(timedOut(mock, now) ? [timedOutMockLine(mock)] : [])],
      passed: false,
    };
  }
  if (m.readiness.mock_count === 0) {
    return rung('Take a diagnostic mock', '/exam-setup?kind=mock', ['A baseline of what you already know, not a readiness verdict.']);
  }
  if (!known(reads.reviewCounts)) return halt(reads.reviewCounts, 'its review queue');
  const { unreviewed, spaced_due: due } = reads.reviewCounts;
  if (unreviewed > 0) return rung(`Review ${unreviewed} missed ${unreviewed === 1 ? 'answer' : 'answers'}`, '/review');
  if (due > 0) return rung(`Do ${due} review ${due === 1 ? 'card' : 'cards'}`, '/practice/spaced');
  return rung('Take another mock', '/exam-setup?kind=mock');
}

const memberOwner = (m: Subject): Owner => ({ code: `s${m.id}`, name: m.name, prepId: m.id, ref: { kind: 'track', id: m.id } });

function buildSteps(input: DomainHomeInput, today: string, now: number): Step[] {
  const steps: Step[] = [];
  const domainOwner: Owner = {
    code: `d${input.domain.id}`, name: input.domain.name, prepId: null, ref: { kind: 'domain', id: input.domain.id },
  };
  const domainRoadmaps = input.domainReads.roadmaps;
  if (known(domainRoadmaps) && chooseRoadmap(domainRoadmaps, domainOwner.ref)) {
    const rule = roadmapRule(input.domainReads, domainOwner);
    steps.push({ kind: 'domain-roadmap', id: input.domain.id, name: input.domain.name, ...rule, youAreHere: false });
  }
  // You are here: the first certification without a current pass. One whose sittings
  // aren't known yet can't be judged, and the marker never jumps past it.
  let markerOpen = true;
  for (const m of input.members) {
    const reads = input.reads[m.id] ?? {};
    if (m.kind === 'skill') {
      steps.push({ kind: 'skill', id: m.id, name: m.name, ...roadmapRule(reads, memberOwner(m)), youAreHere: false });
      continue;
    }
    const { passed, ...rule } = certificationRule(m, reads, today, now);
    const youAreHere = markerOpen && passed === false;
    if (passed !== true) markerOpen = false;
    steps.push({ kind: 'certification', id: m.id, name: m.name, ...rule, youAreHere });
  }
  return steps;
}

// ---- Pick up here ----------------------------------------------------------------------

function topicItems(reads: ContextReads, owner: Owner): PickUpItem[] {
  if (!known(reads.roadmaps)) return [];
  const items: PickUpItem[] = [];
  for (const r of reads.roadmaps.filter((x: RoadmapSummary) => x.status_here === 'active')) {
    const detail = reads.details?.[r.id];
    if (!known(detail)) continue;
    for (const phase of livePhases(detail)) {
      for (const t of phase.topics.filter((x) => x.status === 'in_progress')) {
        items.push({
          key: topicKey(owner, r.enrolment_id, t.id), kind: 'topic', title: t.title, owner: owner.name,
          actionLabel: 'Resume topic', since: t.started_at ?? null, lines: [],
          to: `/roadmaps/${r.id}/topics/${t.id}`, prepId: owner.prepId,
        });
      }
    }
  }
  return items;
}

/** Whether an attempt is this owner's, by the row's own columns. */
const ownedBy = (a: WireLearningAttempt, owner: Owner) => (owner.ref.kind === 'domain'
  ? a.learning_domain_id === owner.ref.id
  : a.subject_id === owner.ref.id);

/** The latest run of each lab track whose `retrieve` stage isn't completed (D7). */
function labRunItems(attempts: WireLearningAttempt[], owner: Owner): PickUpItem[] {
  const items: PickUpItem[] = [];
  for (const lab of LABS) {
    const ids: LabIds = lab.ids;
    const runs = new Map<string, { run: number; rows: WireLearningAttempt[] }>();
    for (const a of attempts) {
      const parsed = parseStageUid(a.attempt_uid, ids);
      if (!parsed || !a.challenge_id.startsWith(ids.challenge)) continue;
      const parsedOwner = (parsed.context ?? 'track') === owner.ref.kind && parsed.subjectId === owner.ref.id;
      if (!parsedOwner) continue;
      const seen = runs.get(parsed.track);
      if (!seen || parsed.run > seen.run) runs.set(parsed.track, { run: parsed.run, rows: [a] });
      else if (parsed.run === seen.run) seen.rows.push(a);
    }
    for (const [track, { run, rows }] of runs) {
      const retrieved = rows.some((a) => parseStageUid(a.attempt_uid, ids)?.stage === 'retrieve' && a.completed_at);
      if (retrieved) continue;
      const slug = slugOf(track);
      const mode = track.includes('.') ? track.slice(slug.length + 1) : null;
      const experiment = lab.experiments.find((e) => e.slug === slug);
      const since = rows.map((a) => a.started_at).sort()[0] ?? null;
      const prefix = runPrefix({
        subjectId: owner.ref.id, ...(owner.ref.kind === 'domain' ? { context: 'domain' as const } : {}), track, run,
      }, ids);
      items.push({
        key: `run:${prefix}`, kind: 'lab-run', title: `${lab.name}: ${experiment?.title ?? slug}`, owner: owner.name,
        actionLabel: 'Continue', since, lines: [],
        to: `${lab.basePath}/${slug}${mode ? `?mode=${mode}` : ''}`, prepId: owner.prepId,
      });
    }
  }
  return items;
}

/** Lakehouse challenges still open: an `lk:` attempt with no `completed_at` (D7). */
function lakehouseItems(attempts: WireLearningAttempt[], owner: Owner): PickUpItem[] {
  return attempts.filter((a) => a.attempt_uid.startsWith('lk:') && !a.completed_at).map((a) => ({
    key: `lk:${a.attempt_uid}`, kind: 'lakehouse' as const, title: 'Lakehouse Lab challenge', owner: owner.name,
    actionLabel: 'Continue', since: a.started_at, lines: [], to: '/databricks-sandbox', prepId: owner.prepId,
  }));
}

const CHECK = /^([^/]+)\/([^/]+)\/check\/(\d+)$/;
const VERSION = /pack_version=(\d+)/;

/**
 * Scenarios with unanswered checks (D6): at least one check answered here and fewer
 * than all of them, or a check attempt left open. The count comes from the pack's own
 * content; with the pack unknown only an open attempt counts, never a guess.
 */
/** The pack versions a context reads: the Domain's pins, or a preparation's effective packs. */
function versionsInEffect(owner: Owner, input: DomainHomeInput): Map<string, number> {
  const packs = owner.ref.kind === 'domain'
    ? input.domain.content_packs ?? []
    : input.members.find((m) => m.id === owner.ref.id)?.content_packs ?? [];
  return new Map(packs.map((p) => [p.pack_id, p.pack_version]));
}

function scenarioItems(attempts: WireLearningAttempt[], owner: Owner, input: DomainHomeInput): PickUpItem[] {
  // Checks are answered afresh per pack version, and the scenario page shows only the
  // version this context reads: work in any other version is history, not unfinished.
  const inEffect = versionsInEffect(owner, input);
  const byScenario = new Map<string, { pack: string; version: number; id: string; answered: Set<number>; open: boolean; since: string[] }>();
  for (const a of attempts) {
    const check = CHECK.exec(a.challenge_id);
    const version = VERSION.exec(a.scenario_fingerprint);
    if (!check || !version || inEffect.get(check[1]) !== Number(version[1])) continue;
    const key = `${check[1]}@${version[1]}:${check[2]}`;
    const entry = byScenario.get(key) ?? {
      pack: check[1], version: Number(version[1]), id: check[2], answered: new Set<number>(), open: false, since: [],
    };
    if (a.completed_at) entry.answered.add(Number(check[3]));
    else entry.open = true;
    entry.since.push(a.started_at);
    byScenario.set(key, entry);
  }
  const items: PickUpItem[] = [];
  for (const [key, e] of byScenario) {
    const detail = input.packDetails[`${e.pack}@${e.version}`];
    const scenario = known(detail)
      ? detail.scenario_levels.flatMap((l) => l.scenarios).find((s) => s.id === e.id)
      : undefined;
    const checks = scenario?.content?.check.length;
    const unfinished = e.open || (checks !== undefined && e.answered.size > 0 && e.answered.size < checks);
    if (!unfinished) continue;
    items.push({
      key: `scenario:${owner.code}:${key}`, kind: 'scenario', title: scenario?.title ?? e.id, owner: owner.name,
      actionLabel: 'Continue', since: [...e.since].sort()[0] ?? null, lines: [],
      to: `/scenarios/${e.pack}/${e.id}`, prepId: owner.prepId,
    });
  }
  return items;
}

/** "It could be A's or B's (archived)": the possible owners of an uncertain paper, by name. */
function possibleOwners(s: UnfinishedSession, input: DomainHomeInput): string {
  // Named from what is known, and nothing claimed about one that isn't: the provider's
  // list leaves archived preparations out, so a member archived here is looked up in
  // `archivedMembers`, and an id found nowhere is "another preparation".
  const names = s.possible_subject_ids.map((id) => {
    const archivedHere = input.archivedMembers.find((x) => x.id === id);
    if (archivedHere) return `${archivedHere.name}'s (archived)`;
    const p = input.preparations.find((x) => x.id === id);
    if (!p) return "another preparation's";
    const mark = p.is_archived ? ' (archived)' : p.learning_domain_id !== input.domain.id ? ' (not in this Domain)' : '';
    return `${p.name}'s${mark}`;
  });
  if (names.length === 1) return `This paper names no preparation. It may be ${names[0]}.`;
  return `This paper names no preparation. It could be ${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}.`;
}

function sessionItem(s: UnfinishedSession, owner: Subject | null, input: DomainHomeInput, now: number): PickUpItem {
  const out = timedOut(s, now);
  const lines: string[] = [];
  if (owner === null) lines.push(possibleOwners(s, input));
  if (!s.resumable) lines.push(`Started ${localDayLabel(s.started_at)}`);
  if (out) {
    lines.push(`Time ran out: opening it asks before it submits the ${answersWord(s.answered)} already saved on the server`
      + `${s.session_kind === 'mock' ? ', and it counts as a mock' : ''}.`);
  }
  return {
    key: sessionKey(s), kind: 'session', title: s.title, owner: owner?.name ?? null,
    actionLabel: owner === null ? 'Open…' : out ? 'Submit saved answers' : 'Continue',
    since: s.started_at, lines, to: sessionTo(s), prepId: owner?.id ?? null,
    session: {
      id: s.session_id, timed: !!s.time_allowed_seconds, timedOut: out, kind: s.session_kind,
      uncertain: owner === null, answered: s.answered,
    },
  };
}

function buildPickUp(input: DomainHomeInput, steps: Step[], now: number): { pickUp: PickUpItem[]; pickUpUnknown: string[] } {
  const actions = new Set(steps.map((s) => s.actionKey).filter((k): k is string => k !== null));
  const items: PickUpItem[] = [];
  const unknown: string[] = [];
  const domainOwner: Owner = {
    code: `d${input.domain.id}`, name: input.domain.name, prepId: null, ref: { kind: 'domain', id: input.domain.id },
  };
  const contexts: { owner: Owner; reads: ContextReads }[] = [
    { owner: domainOwner, reads: input.domainReads },
    ...input.members.map((m) => ({ owner: memberOwner(m), reads: input.reads[m.id] ?? {} })),
  ];
  for (const { owner, reads } of contexts) {
    let missing = !known(reads.roadmaps) || !known(reads.attempts);
    items.push(...topicItems(reads, owner));
    if (known(reads.roadmaps)) {
      for (const r of reads.roadmaps.filter((x) => x.status_here === 'active')) {
        if (!known(reads.details?.[r.id])) missing = true;
      }
    }
    if (known(reads.attempts)) {
      const own = reads.attempts.filter((a) => ownedBy(a, owner));
      items.push(...labRunItems(own, owner), ...lakehouseItems(own, owner), ...scenarioItems(own, owner, input));
    }
    if (owner.prepId !== null && !known((reads as MemberReads).unfinished)) missing = true;
    if (missing) unknown.push(owner.name);
  }
  // Sessions: once each, by id. An uncertain one is listed by every member that may own it.
  const seen = new Set<number>();
  for (const m of input.members) {
    const unfinished = (input.reads[m.id] ?? {}).unfinished;
    if (!known(unfinished)) continue;
    for (const s of unfinished) {
      if (seen.has(s.session_id)) continue;
      seen.add(s.session_id);
      items.push(sessionItem(s, s.ownership === 'uncertain' ? null : m, input, now));
    }
  }
  const pickUp = items
    .filter((i) => !actions.has(i.key))
    .sort((a, b) => (b.since ? serverTimeMs(b.since) : -Infinity) - (a.since ? serverTimeMs(a.since) : -Infinity));
  return { pickUp, pickUpUnknown: unknown };
}

export function buildDomainHome(input: DomainHomeInput, today: string, now: number): DomainHomeModel {
  const steps = buildSteps(input, today, now);
  return { steps, ...buildPickUp(input, steps, now) };
}
