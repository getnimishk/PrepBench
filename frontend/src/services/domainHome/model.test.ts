// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { describe, expect, it } from 'vitest';
import { buildDomainHome } from './model';
import {
  DAY, NOW, TODAY, ago, attempt, cert, domain, input, roadmap, session, sitting, skill, topic, withRoadmaps,
} from './fixtures';
import type { ContentPackDetail } from '../../types/contentPack';
import type { DomainHomeInput, DomainHomeModel, Step } from './types';

const build = (i: DomainHomeInput, now = NOW): DomainHomeModel => buildDomainHome(i, TODAY, now);
const stepOf = (m: DomainHomeModel, id: number): Step => {
  const s = m.steps.find((x) => x.id === id && x.kind !== 'domain-roadmap');
  if (!s) throw new Error(`no step for ${id}`);
  return s;
};
const keys = (m: DomainHomeModel) => m.pickUp.map((p) => p.key);
const href = (t: { to: string; prepId: number | null }) => t.to;

const ADF = skill(6, 'ADF');
const CCDAK = cert(4, 'CCDAK');

describe('Domain Home: a skill', () => {
  it('a skill\'s in-progress topic is its action, "Resume: …", and is not under Pick up here', () => {
    const t = topic('Copy activity', 'in_progress');
    const r = roadmap(11, 'ADF Roadmap', [topic('Linked services', 'completed'), t, topic('Triggers')]);
    const m = build(input({ members: [ADF], reads: { 6: withRoadmaps(r) } }));
    const step = stepOf(m, 6);
    expect(step.action).toMatchObject({ label: 'Resume: Copy activity', to: `/roadmaps/11/topics/${t.id}`, prepId: 6 });
    expect(step.actionKey).toBe(`topic:s6:1100:${t.id}`);
    expect(keys(m)).not.toContain(step.actionKey);
  });

  it('a skill with no topic in progress says "Start: <next>"', () => {
    const next = topic('Triggers');
    const r = roadmap(11, 'ADF Roadmap', [topic('Linked services', 'completed'), next]);
    const step = stepOf(build(input({ members: [ADF], reads: { 6: withRoadmaps(r) } })), 6);
    expect(step.action).toMatchObject({ label: 'Start: Triggers', to: `/roadmaps/11/topics/${next.id}` });
    expect(step.actionKey).toBeNull();
  });

  it('a skill with no active roadmap says "Start a roadmap"', () => {
    const none = stepOf(build(input({ members: [ADF] })), 6);
    expect(none.action).toMatchObject({ label: 'Start a roadmap', to: '/roadmaps', prepId: 6 });
    const linked = roadmap(12, 'Linked', [topic('A')], { status_here: 'available', associated_subject_ids: [6] });
    const withLinked = stepOf(build(input({ members: [ADF], reads: { 6: withRoadmaps(linked) } })), 6);
    expect(withLinked.action).toMatchObject({ label: 'Start a roadmap', to: '/roadmaps/12' });
  });

  it('a skill whose every topic is done or skipped has no action and says so', () => {
    const r = roadmap(11, 'Done', [topic('A', 'completed'), topic('B', 'skipped')]);
    const step = stepOf(build(input({ members: [ADF], reads: { 6: withRoadmaps(r) } })), 6);
    expect(step.action).toBeNull();
    expect(step.lines).toContain('Every topic is demonstrated or skipped.');
  });
});

describe('Domain Home: the certification ladder', () => {
  const ladder = (over: Parameters<typeof cert>[2], reads: DomainHomeInput['reads'][number] = {}) =>
    stepOf(build(input({ members: [cert(4, 'CCDAK', over)], reads: { 4: reads } })), 4);

  it('no questions → Import its question bank', () => {
    expect(ladder({ question_count: 0, has_exam_profile: false }).action)
      .toMatchObject({ label: 'Import its question bank', to: '/question-bank', prepId: 4 });
  });

  it('no exam profile → Add its exam format and pass mark', () => {
    expect(ladder({ has_exam_profile: false }).action)
      .toMatchObject({ label: 'Add its exam format and pass mark', to: '/preparations/4/edit' });
  });

  it('a resumable mock → Finish your mock, linking /exam/<id>', () => {
    const s = session(4);
    const step = ladder({}, { unfinished: [s], reviewCounts: { unreviewed: 3, spaced_due: 2 } });
    expect(step.action).toMatchObject({ label: 'Finish your mock', to: `/exam/${s.session_id}`, prepId: 4 });
    expect(step.actionKey).toBe(`session:${s.session_id}`);
  });

  it('no full mock → Take a diagnostic mock, with the baseline line, never a verdict', () => {
    const step = ladder({ readiness: { mock_count: 0 } as never }, { reviewCounts: { unreviewed: 3, spaced_due: 2 } });
    expect(step.action).toMatchObject({ label: 'Take a diagnostic mock', to: '/exam-setup?kind=mock' });
    expect(step.lines).toEqual(['A baseline of what you already know, not a readiness verdict.']);
  });

  it('unreviewed misses → Review <n> missed answers', () => {
    expect(ladder({}, { reviewCounts: { unreviewed: 3, spaced_due: 2 } }).action)
      .toMatchObject({ label: 'Review 3 missed answers', to: '/review' });
  });

  it('cards due → Do <n> review cards', () => {
    expect(ladder({}, { reviewCounts: { unreviewed: 0, spaced_due: 2 } }).action)
      .toMatchObject({ label: 'Do 2 review cards', to: '/practice/spaced' });
  });

  it('otherwise → Take another mock', () => {
    expect(ladder({}).action).toMatchObject({ label: 'Take another mock', to: '/exam-setup?kind=mock' });
  });

  it('a certification\'s in-progress topic never replaces its ladder; it is under Pick up here with "Resume topic"', () => {
    const t = topic('Event Streaming Fundamentals', 'in_progress');
    const r = roadmap(21, 'Kafka', [t]);
    const m = build(input({
      members: [cert(4, 'CCDAK', { readiness: { mock_count: 0 } as never })], reads: { 4: withRoadmaps(r) },
    }));
    expect(stepOf(m, 4).action?.label).toBe('Take a diagnostic mock');
    const item = m.pickUp.find((p) => p.key === `topic:s4:2100:${t.id}`);
    expect(item).toMatchObject({ title: 'Event Streaming Fundamentals', owner: 'CCDAK', actionLabel: 'Resume topic', prepId: 4 });
  });
});

describe('Domain Home: recorded sittings', () => {
  it('a current recorded pass: no action, "Passed <date> · valid to <date>"', () => {
    const step = stepOf(build(input({
      members: [CCDAK], reads: { 4: { sittings: [sitting({ sat_on: '2026-03-02', valid_until: '2028-03-02' })] } },
    })), 4);
    expect(step.action).toBeNull();
    expect(step.lines).toContain('Passed 2 Mar 2026 · valid to 2 Mar 2028');
    expect(step.youAreHere).toBe(false);
  });

  it('a pass with no expiry reads "Passed <date>"', () => {
    const step = stepOf(build(input({ members: [CCDAK], reads: { 4: { sittings: [sitting({ sat_on: '2026-03-02' })] } } })), 4);
    expect(step.lines).toContain('Passed 2 Mar 2026');
  });

  it('an expired pass: "Passed <date> · expired <date>" and the ladder runs', () => {
    const step = stepOf(build(input({
      members: [CCDAK], reads: { 4: { sittings: [sitting({ sat_on: '2023-03-02', valid_until: '2025-03-02' })] } },
    })), 4);
    expect(step.lines).toContain('Passed 2 Mar 2023 · expired 2 Mar 2025');
    expect(step.action?.label).toBe('Take another mock');
  });

  it('a failed sitting changes nothing on the ladder', () => {
    const step = stepOf(build(input({ members: [CCDAK], reads: { 4: { sittings: [sitting({ result: 'failed' })] } } })), 4);
    expect(step.action?.label).toBe('Take another mock');
    expect(step.lines.join(' ')).not.toMatch(/Passed/);
  });

  it('a superseded pass is not a pass', () => {
    const step = stepOf(build(input({
      members: [CCDAK], reads: { 4: { sittings: [sitting({ effective: false, superseded_by_id: 99 })] } },
    })), 4);
    expect(step.action?.label).toBe('Take another mock');
  });
});

describe('Domain Home: You are here', () => {
  it('You are here is the first certification without a current pass; skills never carry it', () => {
    const a = cert(1, 'Associate');
    const p = cert(2, 'Professional');
    const m = build(input({
      members: [skill(3, 'Data Platform'), a, p],
      reads: { 1: { sittings: [sitting({ sat_on: '2026-05-01', valid_until: '2028-05-01' })] } },
    }));
    expect(m.steps.map((s) => [s.id, s.youAreHere])).toEqual([[3, false], [1, false], [2, true]]);
  });

  it('a READY verdict is not a pass', () => {
    const ready = cert(1, 'Associate', { readiness: { state: 'ready', mock_count: 5 } as never });
    expect(stepOf(build(input({ members: [ready] })), 1).youAreHere).toBe(true);
  });

  it('a certification whose sittings are still loading takes no marker, and none goes past it', () => {
    const m = build(input({ members: [cert(1, 'A'), cert(2, 'B')], reads: { 1: { sittings: undefined } } }));
    expect(m.steps.map((s) => s.youAreHere)).toEqual([false, false]);
  });
});

describe('Domain Home: one preparation', () => {
  it("a single-preparation Domain's one step has its action", () => {
    const m = build(input({ members: [CCDAK] }));
    expect(m.steps).toHaveLength(1);
    expect(m.steps[0].action?.label).toBe('Take another mock');
  });
});

describe('Domain Home: the Domain\'s own roadmap', () => {
  it('is the first step, with plain links, and its in-progress topic is the action', () => {
    const t = topic('Lakehouse basics', 'in_progress');
    const r = roadmap(31, 'Databricks path', [t], { status_here: 'active' });
    const m = build(input({ members: [ADF], domainReads: { ...withRoadmaps(r), attempts: [] } }));
    expect(m.steps[0]).toMatchObject({ kind: 'domain-roadmap', id: 50, name: 'Databricks' });
    expect(m.steps[0].action).toMatchObject({ label: 'Resume: Lakehouse basics', prepId: null });
    expect(m.steps[0].actionKey).toBe(`topic:d50:3100:${t.id}`);
  });
});

describe('Domain Home: unfinished sessions', () => {
  it('a mock older than three days is not Finish your mock: the ladder continues and the mock is under Pick up here with "Started <date>"', () => {
    const old = session(4, { started_at: '2026-12-07T09:00:00', resumable: false });
    const m = build(input({ members: [CCDAK], reads: { 4: { unfinished: [old] } } }));
    expect(stepOf(m, 4).action?.label).toBe('Take another mock');
    const item = m.pickUp.find((p) => p.key === `session:${old.session_id}`);
    expect(item?.lines).toContain('Started 7 Dec 2026');
    expect(item?.actionLabel).toBe('Continue');
  });

  it('with a current recorded pass, every unfinished mock, old or recent, is under Pick up here and the step has no action', () => {
    const recent = session(4);
    const old = session(4, { resumable: false, started_at: ago(10 * DAY) });
    const m = build(input({
      members: [CCDAK], reads: { 4: { unfinished: [recent, old], sittings: [sitting({ valid_until: '2028-01-01' })] } },
    }));
    expect(stepOf(m, 4).action).toBeNull();
    expect(keys(m)).toEqual(expect.arrayContaining([`session:${recent.session_id}`, `session:${old.session_id}`]));
  });

  it('a drill and a mock both unfinished: the mock is the action and the drill is under Pick up here', () => {
    const drill = session(4, { session_kind: 'drill', started_at: ago(60) });
    const mock = session(4, { started_at: ago(600) });
    const m = build(input({ members: [CCDAK], reads: { 4: { unfinished: [drill, mock] } } }));
    expect(stepOf(m, 4).actionKey).toBe(`session:${mock.session_id}`);
    expect(keys(m)).toEqual([`session:${drill.session_id}`]);
  });

  it('two resumable mocks: the newest is the action and the other is under Pick up here', () => {
    const newer = session(4, { started_at: ago(60) });
    const older = session(4, { started_at: ago(2 * DAY) });
    const m = build(input({ members: [CCDAK], reads: { 4: { unfinished: [newer, older] } } }));
    expect(stepOf(m, 4).actionKey).toBe(`session:${newer.session_id}`);
    expect(keys(m)).toEqual([`session:${older.session_id}`]);
  });

  it('a ladder stopped at an earlier rung (no exam profile) leaves its unfinished mock under Pick up here', () => {
    const mock = session(4);
    const m = build(input({ members: [cert(4, 'CCDAK', { has_exam_profile: false })], reads: { 4: { unfinished: [mock] } } }));
    expect(stepOf(m, 4).action?.label).toBe('Add its exam format and pass mark');
    expect(keys(m)).toEqual([`session:${mock.session_id}`]);
  });

  it("a skill's unfinished drill is under Pick up here, and the skill's step keeps its roadmap action", () => {
    const drill = session(6, { session_kind: 'drill' });
    const m = build(input({ members: [ADF], reads: { 6: { unfinished: [drill] } } }));
    expect(stepOf(m, 6).action?.label).toBe('Start a roadmap');
    expect(m.pickUp.find((p) => p.key === `session:${drill.session_id}`)).toMatchObject({ owner: 'ADF', actionLabel: 'Continue' });
  });

  it('an untimed session older than three days offers Continue, with no timeUp marker', () => {
    const old = session(4, { session_kind: 'drill', resumable: false, started_at: ago(10 * DAY) });
    const item = build(input({ members: [CCDAK], reads: { 4: { unfinished: [old] } } })).pickUp[0];
    expect(item.actionLabel).toBe('Continue');
    expect(href(item)).toBe(`/exam/${old.session_id}`);
  });

  it('a timed-out session never offers Continue: it says opening it asks before submitting the saved answers, and offers Submit saved answers', () => {
    const drill = session(4, { session_kind: 'drill', time_allowed_seconds: 600, started_at: ago(700), answered: 4 });
    const oldMock = session(4, { time_allowed_seconds: 3600, started_at: ago(5 * DAY), resumable: false, answered: 1 });
    const m = build(input({ members: [CCDAK], reads: { 4: { unfinished: [drill, oldMock] } } }));
    const d = m.pickUp.find((p) => p.key === `session:${drill.session_id}`)!;
    expect(d.actionLabel).toBe('Submit saved answers');
    expect(d.lines).toContain('Time ran out: opening it asks before it submits the 4 answers already saved on the server.');
    const o = m.pickUp.find((p) => p.key === `session:${oldMock.session_id}`)!;
    expect(o.lines).toContain(
      'Time ran out: opening it asks before it submits the 1 answer already saved on the server, and it counts as a mock.',
    );
  });

  it('a resumable mock whose time is up is the ladder\'s "Submit your timed-out mock", with the same warning', () => {
    const mock = session(4, { time_allowed_seconds: 3600, started_at: ago(3700), answered: 7, time_up: true });
    const step = stepOf(build(input({ members: [CCDAK], reads: { 4: { unfinished: [mock] } } })), 4);
    expect(step.action).toMatchObject({ label: 'Submit your timed-out mock', to: `/exam/${mock.session_id}?timeUp=ask` });
    expect(step.lines).toContain(
      'Time ran out. Opening it asks before it submits the 7 answers already saved on the server, and it counts as a mock.',
    );
  });

  it('the same input built at a later now turns Continue into Submit saved answers, and Finish your mock into Submit your timed-out mock', () => {
    const start = '2026-12-17T11:00:00';
    const deadline = Date.parse(`${start}Z`) + 3600_000;
    const mock = session(4, { started_at: start, time_allowed_seconds: 3600 });
    const drill = session(4, { session_kind: 'drill', started_at: start, time_allowed_seconds: 3600 });
    const i = input({ members: [CCDAK], reads: { 4: { unfinished: [mock, drill] } } });
    const before = build(i, deadline - 1000);
    const at = build(i, deadline);
    expect(stepOf(before, 4).action?.label).toBe('Finish your mock');
    expect(before.pickUp[0].actionLabel).toBe('Continue');
    expect(stepOf(at, 4).action?.label).toBe('Submit your timed-out mock');
    expect(at.pickUp[0].actionLabel).toBe('Submit saved answers');
  });

  it('every timed session\'s link carries timeUp=ask, and an untimed one\'s does not', () => {
    const timed = session(4, { session_kind: 'drill', time_allowed_seconds: 3600 });
    const untimed = session(4, { session_kind: 'drill' });
    const roomy = session(4, { session_kind: 'drill', time_allowed_seconds: 365 * DAY });
    const timedMock = session(4, { time_allowed_seconds: 3600 });
    const m = build(input({ members: [CCDAK], reads: { 4: { unfinished: [timedMock, timed, untimed, roomy] } } }));
    expect(m.pickUp.find((p) => p.key === `session:${roomy.session_id}`)?.to).toBe(`/exam/${roomy.session_id}?timeUp=ask`);
    expect(stepOf(m, 4).action?.to).toBe(`/exam/${timedMock.session_id}?timeUp=ask`);
    expect(m.pickUp.find((p) => p.key === `session:${timed.session_id}`)?.to).toBe(`/exam/${timed.session_id}?timeUp=ask`);
    expect(m.pickUp.find((p) => p.key === `session:${untimed.session_id}`)?.to).toBe(`/exam/${untimed.session_id}`);
  });
});

describe('Domain Home: whose session it is (R7)', () => {
  it('a session with a real subject_id is under its owner only', () => {
    const s = session(4, { session_kind: 'drill' });
    const m = build(input({ members: [CCDAK, ADF], reads: { 4: { unfinished: [s] } } }));
    expect(m.pickUp.filter((p) => p.key === `session:${s.session_id}`)).toEqual([
      expect.objectContaining({ owner: 'CCDAK', prepId: 4 }),
    ]);
  });

  it('a session attributed by its certification is under that preparation', () => {
    const s = session(null, { ownership: 'certification', possible_subject_ids: [4], session_kind: 'drill' });
    const item = build(input({ members: [CCDAK], reads: { 4: { unfinished: [s] } } })).pickUp[0];
    expect(item).toMatchObject({ owner: 'CCDAK', prepId: 4, actionLabel: 'Continue' });
  });

  it('an uncertain session two members list appears once as Ownership unclear, naming both, and is under neither', () => {
    const a = cert(1, 'Associate');
    const b = cert(2, 'Associate Copy');
    const s = session(null, { ownership: 'uncertain', possible_subject_ids: [1, 2], session_kind: 'drill' });
    const m = build(input({ members: [a, b], reads: { 1: { unfinished: [s] }, 2: { unfinished: [s] } } }));
    const items = m.pickUp.filter((p) => p.key === `session:${s.session_id}`);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ owner: null, actionLabel: 'Open…' });
    expect(items[0].lines).toContain("This paper names no preparation. It could be Associate's or Associate Copy's.");
  });

  it('a General session is Ownership unclear even with one possible preparation, and is never that step\'s action', () => {
    const s = session(null, { ownership: 'uncertain', possible_subject_ids: [4] });
    const m = build(input({ members: [CCDAK], reads: { 4: { unfinished: [s], reviewCounts: { unreviewed: 2, spaced_due: 0 } } } }));
    expect(stepOf(m, 4).action?.label).toBe('Review 2 missed answers');
    expect(m.pickUp[0]).toMatchObject({ key: `session:${s.session_id}`, owner: null });
    expect(m.pickUp[0].lines).toContain("This paper names no preparation. It may be CCDAK's.");
  });

  it('an uncertain session names a possible preparation outside the Domain, and an archived one, as such', () => {
    const s = session(null, { ownership: 'uncertain', possible_subject_ids: [4, 90, 91], session_kind: 'drill' });
    const i = input({ members: [CCDAK], reads: { 4: { unfinished: [s] } } });
    i.preparations.push(
      { id: 90, name: 'Old CCDAK', is_archived: true, learning_domain_id: 50 },
      { id: 91, name: 'Other CCDAK', is_archived: false, learning_domain_id: null },
    );
    expect(build(i).pickUp[0].lines).toContain(
      "This paper names no preparation. It could be CCDAK's, Old CCDAK's (archived) or Other CCDAK's (not in this Domain).",
    );
  });

  it('an uncertain session naming an archived member of this Domain absent from preparations says (archived), never (not in this Domain)', () => {
    const s = session(null, { ownership: 'uncertain', possible_subject_ids: [4, 2, 77], session_kind: 'drill' });
    const i = input({ members: [CCDAK], archivedMembers: [{ id: 2, name: 'Old CCDAK' }], reads: { 4: { unfinished: [s] } } });
    expect(build(i).pickUp[0].lines).toContain(
      "This paper names no preparation. It could be CCDAK's, Old CCDAK's (archived) or another preparation's.",
    );
  });

  it("an uncertain session's link names no preparation", () => {
    const s = session(null, { ownership: 'uncertain', possible_subject_ids: [4], session_kind: 'drill', time_allowed_seconds: 600 });
    const item = build(input({ members: [CCDAK], reads: { 4: { unfinished: [s] } } })).pickUp[0];
    expect(item.prepId).toBeNull();
    expect(item.to).toBe(`/exam/${s.session_id}?timeUp=ask`);
  });
});

const PACK = {
  pack_id: 'kafka', version: 2, title: 'Kafka', summary: '', docs_url: '', source_notes: '', chapters: [],
  diagnostic_questions: [],
  scenario_levels: [{
    name: 'L1', about: '', scenarios: [{
      id: 'lag', number: 1, title: 'Consumer lag', outcome: '', sources: '', chapter: 'c',
      content: { check: [{}, {}, {}] },
    }],
  }],
} as unknown as ContentPackDetail;
/** A preparation reading kafka v2, the version PACK is. */
const KAFKA_READER = skill(6, 'ADF', {
  content_packs: [{ pack_id: 'kafka', pack_version: 2, latest_version: 2, title: 'Kafka', source: 'own' }],
});

describe('Domain Home: Pick up here', () => {
  it('a drill in progress is under Pick up here', () => {
    const drill = session(4, { session_kind: 'drill' });
    expect(keys(build(input({ members: [CCDAK], reads: { 4: { unfinished: [drill] } } })))).toEqual([`session:${drill.session_id}`]);
  });

  it('an open lab run, an open Lakehouse challenge and a scenario with an unanswered check are under Pick up here, each with its owner and since', () => {
    const lab = [
      attempt('kb:6:keys:r2:predict', { subject_id: 6, challenge_id: 'kafka.lab.keys.predict', completed_at: ago(DAY), started_at: ago(2 * DAY) }),
      attempt('kb:6:keys:r2:reason', { subject_id: 6, challenge_id: 'kafka.lab.keys.reason', started_at: ago(DAY) }),
      attempt('kb:6:log:r1:retrieve', { subject_id: 6, challenge_id: 'kafka.lab.log.retrieve', completed_at: ago(DAY) }),
    ];
    const lk = attempt('lk:6:semiconductor-v1@1:a1', { subject_id: 6, challenge_id: 'lakehouse.a.a1', started_at: ago(3 * DAY) });
    const checks = [
      attempt('s6:kafka@2:lag:check-0', { subject_id: 6, challenge_id: 'kafka/lag/check/0', scenario_fingerprint: 'pack_version=2', completed_at: ago(DAY), started_at: ago(4 * DAY) }),
    ];
    const m = build(input({
      members: [KAFKA_READER], reads: { 6: { attempts: [...lab, lk, ...checks] } }, packDetails: { 'kafka@2': PACK },
    }));
    expect(m.pickUp.map((p) => [p.key, p.owner, p.since])).toEqual([
      ['run:kb:6:keys:r2:', 'ADF', ago(2 * DAY)],
      [`lk:${lk.attempt_uid}`, 'ADF', ago(3 * DAY)],
      ['scenario:s6:kafka@2:lag', 'ADF', ago(4 * DAY)],
    ]);
    expect(m.pickUp[0]).toMatchObject({ to: '/lab/kafka/keys', prepId: 6, actionLabel: 'Continue' });
    expect(m.pickUp[2]).toMatchObject({ title: 'Consumer lag', to: '/scenarios/kafka/lag' });
  });

  it('a scenario with every check answered is finished, and one whose pack is unknown counts only an open row', () => {
    const all = [0, 1, 2].map((i) => attempt(`s6:kafka@2:lag:check-${i}`, {
      subject_id: 6, challenge_id: `kafka/lag/check/${i}`, scenario_fingerprint: 'pack_version=2', completed_at: ago(DAY),
    }));
    expect(build(input({ members: [KAFKA_READER], reads: { 6: { attempts: all } }, packDetails: { 'kafka@2': PACK } })).pickUp).toEqual([]);
    expect(build(input({ members: [KAFKA_READER], reads: { 6: { attempts: all.slice(0, 1) } } })).pickUp).toEqual([]);
  });

  it('a scenario half-answered at an older pack version is not under Pick up here', () => {
    const PACK_V1 = { ...PACK, version: 1 } as ContentPackDetail;
    const checks = [1, 2].map((v) => attempt(`s6:kafka@${v}:lag:check-0`, {
      subject_id: 6, challenge_id: 'kafka/lag/check/0', scenario_fingerprint: `pack_version=${v}`, completed_at: ago(DAY),
    }));
    const open = attempt('s6:kafka@1:lag:check-1', {
      subject_id: 6, challenge_id: 'kafka/lag/check/1', scenario_fingerprint: 'pack_version=1',
    });
    const reader = skill(6, 'ADF', { content_packs: [{ pack_id: 'kafka', pack_version: 2, latest_version: 3, title: 'Kafka', source: 'own' }] });
    const m = build(input({
      members: [reader], reads: { 6: { attempts: [...checks, open] } }, packDetails: { 'kafka@1': PACK_V1, 'kafka@2': PACK },
    }));
    expect(keys(m)).toEqual(['scenario:s6:kafka@2:lag']);
    const domainRun = attempt('d50:kafka@1:lag:check-0', {
      learning_domain_id: 50, challenge_id: 'kafka/lag/check/0', scenario_fingerprint: 'pack_version=1',
    });
    const inDomain = build(input({
      members: [ADF], domain: domain({ content_packs: [{ pack_id: 'kafka', pack_version: 2, latest_version: 2, title: 'Kafka', source: 'own' }] }),
      domainReads: { roadmaps: [], details: {}, attempts: [domainRun] },
    }));
    expect(inDomain.pickUp).toEqual([]);
  });

  it("the Domain's own items are labelled with the Domain", () => {
    const t = topic('Unity Catalog', 'in_progress');
    const other = roadmap(32, 'Second', [t], { status_here: 'active' });
    const first = roadmap(31, 'First', [topic('A', 'in_progress', { started_at: ago(DAY) })], {
      status_here: 'active', updated_at: '2026-12-16T00:00:00',
    });
    const run = attempt('ab:d50:watermark:r1:predict', { learning_domain_id: 50, challenge_id: 'adf.lab.watermark.predict' });
    const m = build(input({ members: [ADF], domainReads: { ...withRoadmaps(first, other), attempts: [run] } }));
    const owners = m.pickUp.map((p) => [p.key, p.owner, p.prepId]);
    expect(owners).toEqual(expect.arrayContaining([
      [`topic:d50:3200:${t.id}`, 'Databricks', null],
      ['run:ab:d50:watermark:r1:', 'Databricks', null],
    ]));
  });

  it('newest first', () => {
    const a = session(4, { session_kind: 'drill', started_at: ago(3 * DAY), resumable: false });
    const b = session(4, { session_kind: 'drill', started_at: ago(60) });
    expect(keys(build(input({ members: [CCDAK], reads: { 4: { unfinished: [a, b] } } }))))
      .toEqual([`session:${b.session_id}`, `session:${a.session_id}`]);
  });
});

describe('Domain Home: nothing unfinished is dropped and nothing appears twice', () => {
  it('nothing unfinished is dropped and nothing appears twice', () => {
    const x1 = topic('X1', 'in_progress');
    const x2 = topic('X2', 'in_progress');
    const x3 = topic('X3', 'in_progress');
    const sk = skill(6, 'Data Platform');
    const c1 = cert(1, 'Associate');
    const c2 = cert(2, 'Professional');
    const resumable = session(1, { started_at: ago(600) });
    const tenDays = session(1, { started_at: ago(10 * DAY), resumable: false });
    const timedOutDrill = session(1, { session_kind: 'drill', time_allowed_seconds: 600, started_at: ago(900) });
    const drill = session(1, { session_kind: 'drill', started_at: ago(300) });
    const skillDrill = session(6, { session_kind: 'drill' });
    const uncertain = session(null, { ownership: 'uncertain', possible_subject_ids: [1, 2], session_kind: 'drill' });
    const general = session(null, { ownership: 'uncertain', possible_subject_ids: [2] });
    const domainTopic = topic('D1', 'in_progress');
    const run = attempt('dbl:d50:skew:r1:reason', { learning_domain_id: 50, challenge_id: 'databricks.lab.skew.reason' });
    const m = build(input({
      members: [sk, c1, c2],
      reads: {
        6: { ...withRoadmaps(roadmap(61, 'One', [x1, x2]), roadmap(62, 'Two', [x3])), unfinished: [skillDrill] },
        1: { unfinished: [resumable, tenDays, timedOutDrill, drill, uncertain] },
        2: { unfinished: [uncertain, general] },
      },
      domainReads: { ...withRoadmaps(roadmap(70, 'Domain', [domainTopic])), attempts: [run] },
    }));
    const listed = [...m.steps.map((s) => s.actionKey).filter((k): k is string => k !== null), ...keys(m)];
    const expected = [
      `topic:s6:6100:${x1.id}`, `topic:s6:6100:${x2.id}`, `topic:s6:6200:${x3.id}`, `topic:d50:7000:${domainTopic.id}`,
      ...[resumable, tenDays, timedOutDrill, drill, skillDrill, uncertain, general].map((s) => `session:${s.session_id}`),
      'run:dbl:d50:skew:r1:',
    ];
    expect([...listed].sort()).toEqual([...expected].sort());
    expect(new Set(listed).size).toBe(listed.length);
  });
});

describe('Domain Home: archived and retired', () => {
  it('an archived member has no step', () => {
    const m = build(input({ members: [CCDAK], archivedMembers: [{ id: 9, name: 'Old' }] }));
    expect(m.steps.map((s) => s.id)).toEqual([4]);
  });

  it('a retired in-progress topic is neither an action nor under Pick up here', () => {
    const retired = topic('Gone', 'in_progress', { retired_at: '2026-12-01T00:00:00' });
    const next = topic('Next');
    const m = build(input({ members: [ADF], reads: { 6: withRoadmaps(roadmap(11, 'R', [retired, next])) } }));
    expect(stepOf(m, 6).action?.label).toBe('Start: Next');
    expect(m.pickUp).toEqual([]);
  });
});

describe('Domain Home: reads that failed or are loading', () => {
  it('a failed review-count read stops the ladder with no action and says so', () => {
    const step = stepOf(build(input({ members: [CCDAK], reads: { 4: { reviewCounts: 'failed' } } })), 4);
    expect(step.action).toBeNull();
    expect(step.lines).toContain("Couldn't read its review queue, so its next step isn't shown.");
  });

  it('a review-count read still loading stops the ladder too, and never shows a lower rung', () => {
    const step = stepOf(build(input({ members: [CCDAK], reads: { 4: { reviewCounts: undefined } } })), 4);
    expect(step.action).toBeNull();
    expect(step.lines).toContain('Reading its review queue…');
  });

  it('an unfinished read that failed stops the ladder at the mock rung, and Pick up here says whose is missing', () => {
    const m = build(input({ members: [CCDAK], reads: { 4: { unfinished: 'failed' } } }));
    expect(stepOf(m, 4).action).toBeNull();
    expect(m.pickUpUnknown).toEqual(['CCDAK']);
  });
});

describe('Domain Home: separation', () => {
  it('no figure is computed across preparations', () => {
    const m = build(input({ members: [cert(1, 'A'), cert(2, 'B'), ADF] }));
    expect(Object.keys(m).sort()).toEqual(['pickUp', 'pickUpUnknown', 'steps']);
    for (const s of m.steps) {
      expect(Object.keys(s).sort()).toEqual(['action', 'actionKey', 'id', 'kind', 'lines', 'name', 'youAreHere']);
    }
    expect(JSON.stringify(m)).not.toMatch(/total|average|percent|combined|overall/i);
  });

  it('the action links carry the preparation, and the Domain\'s own carry none', () => {
    const m = build(input({ members: [CCDAK], domain: domain({ name: 'Kafka' }) }));
    expect(stepOf(m, 4).action?.prepId).toBe(4);
  });
});
