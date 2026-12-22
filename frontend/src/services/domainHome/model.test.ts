// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { describe, expect, it } from 'vitest';
import { buildDomainHome } from './model';
import {
  DAY, NOW, TODAY, ago, attempt, cert, domain, input, roadmap, session, sitting, skill, topic, withRoadmaps,
} from './fixtures';
import { KAFKA_LAB } from '../kafkaLab/lab';
import { WATERMARK_CHALLENGE } from '../lakehouse/pipelineChallenges';
import type { ContentPackDetail } from '../../types/contentPack';
import type { MockHistoryItem } from '../../types/exam';
import type { InterviewQuestion } from '../../types/interviewQuestion';
import type { EvidenceItem, EvidenceResponse } from '../../types/portfolio';
import type { SubjectContentPack } from '../../types/subject';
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
    expect(step.lines).toContain('Every topic is completed or skipped.');
  });

  it("shows its own roadmap's progress, from that roadmap's summary", () => {
    const r = roadmap(11, 'ADF Roadmap', [topic('Linked services', 'completed'), topic('Copy activity', 'in_progress'), topic('Triggers')]);
    const m = build(input({ members: [ADF], reads: { 6: withRoadmaps(r) } }));
    expect(stepOf(m, 6).lines).toEqual(['1 of 3 topics completed']);
  });

  it('two skills each show their own progress, never a total', () => {
    const KAFKA = skill(7, 'Kafka');
    const a = roadmap(11, 'ADF Roadmap', [topic('Linked services', 'completed'), topic('Triggers')]);
    const k = roadmap(12, 'Kafka Roadmap', [topic('Logs', 'completed'), topic('Keys', 'completed'), topic('Groups'), topic('Commits')]);
    const m = build(input({ members: [ADF, KAFKA], reads: { 6: withRoadmaps(a), 7: withRoadmaps(k) } }));
    expect(stepOf(m, 6).lines).toEqual(['1 of 2 topics completed']);
    expect(stepOf(m, 7).lines).toEqual(['2 of 4 topics completed']);
  });

  it('a roadmap not started here shows no progress line: there is no progress here to show', () => {
    const r = roadmap(11, 'ADF Roadmap', [topic('Triggers')], { status_here: 'available', associated_subject_ids: [6] });
    const m = build(input({ members: [ADF], reads: { 6: withRoadmaps(r) } }));
    expect(stepOf(m, 6).action?.label).toBe('Start a roadmap');
    expect(stepOf(m, 6).lines).toEqual([]);
  });

  it('a started roadmap with no topics says "No topics yet", never "0 of 0" and never "every topic is done"', () => {
    const r = roadmap(11, 'Empty roadmap', []);
    const step = stepOf(build(input({ members: [ADF], reads: { 6: withRoadmaps(r) } })), 6);
    expect(step.action).toBeNull();
    expect(step.lines).toEqual(['No topics yet']);
  });

  it("a roadmap whose detail failed keeps its own summary's count, says the detail is missing, and borrows nothing", () => {
    const KAFKA = skill(7, 'Kafka');
    const a = roadmap(11, 'ADF Roadmap', [topic('Linked services', 'completed'), topic('Copy activity'), topic('Triggers')]);
    const k = roadmap(12, 'Kafka Roadmap', [topic('Logs', 'completed'), topic('Keys', 'completed')]);
    const m = build(input({
      members: [ADF, KAFKA],
      reads: { 6: { roadmaps: [a.summary], details: { 11: 'failed' } }, 7: withRoadmaps(k) },
    }));
    expect(stepOf(m, 6).action).toBeNull();
    expect(stepOf(m, 6).lines).toEqual(['1 of 3 topics completed', "Couldn't read its roadmap, so its next step isn't shown."]);
    expect(stepOf(m, 7).lines).toEqual(['2 of 2 topics completed', 'Every topic is completed or skipped.']);
  });

  it('a roadmap with no topics in its summary, whose detail failed, shows only that it could not be read', () => {
    const r = roadmap(11, 'Empty roadmap', []);
    const step = stepOf(build(input({ members: [ADF], reads: { 6: { roadmaps: [r.summary], details: { 11: 'failed' } } } })), 6);
    expect(step.lines).toEqual(["Couldn't read its roadmap, so its next step isn't shown."]);
  });

  it('a roadmap with no topics in its summary, whose detail is still loading, says only that it is reading', () => {
    const r = roadmap(11, 'Empty roadmap', []);
    const step = stepOf(build(input({ members: [ADF], reads: { 6: { roadmaps: [r.summary], details: {} } } })), 6);
    expect(step.lines).toEqual(['Reading its roadmap…']);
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

  it("shows the Domain roadmap's own progress", () => {
    const r = roadmap(31, 'Databricks path', [topic('Lakehouse basics', 'completed'), topic('Delta')], { status_here: 'active' });
    const m = build(input({ members: [ADF], domainReads: { ...withRoadmaps(r), attempts: [] } }));
    expect(m.steps[0]).toMatchObject({ kind: 'domain-roadmap', lines: ['1 of 2 topics completed'] });
  });

  it('the Domain\'s own started roadmap with no topics says "No topics yet"', () => {
    const r = roadmap(31, 'Databricks path', [], { status_here: 'active' });
    const m = build(input({ members: [ADF], domainReads: { ...withRoadmaps(r), attempts: [] } }));
    expect(m.steps[0]).toMatchObject({ kind: 'domain-roadmap', action: null, lines: ['No topics yet'] });
  });

  it("the Domain's own roadmap whose detail failed keeps its summary's count and never a skill's", () => {
    const r = roadmap(31, 'Databricks path', [topic('Lakehouse basics', 'completed'), topic('Delta')], { status_here: 'active' });
    const s = roadmap(11, 'ADF Roadmap', [topic('A', 'completed'), topic('B', 'completed'), topic('C')]);
    const m = build(input({
      members: [ADF],
      reads: { 6: withRoadmaps(s) },
      domainReads: { roadmaps: [r.summary], details: { 31: 'failed' }, attempts: [] },
    }));
    expect(m.steps[0]).toMatchObject({
      kind: 'domain-roadmap', action: null,
      lines: ['1 of 2 topics completed', "Couldn't read its roadmap, so its next step isn't shown."],
    });
    expect(stepOf(m, 6).lines).toEqual(['2 of 3 topics completed']);
  });

  // I1/I2 review M3: one roadmap definition, started in the Domain and by a skill, with different progress.
  it('the same roadmap in the Domain and in a skill shows each context its own progress', () => {
    const here = roadmap(31, 'Shared path', [topic('One', 'completed'), topic('Two')], { status_here: 'active' });
    const there = roadmap(31, 'Shared path', [topic('One', 'completed'), topic('Two', 'completed'), topic('Three')]);
    const m = build(input({ members: [ADF], reads: { 6: withRoadmaps(there) }, domainReads: { ...withRoadmaps(here), attempts: [] } }));
    expect(m.steps[0]).toMatchObject({ kind: 'domain-roadmap', lines: ['1 of 2 topics completed'] });
    expect(stepOf(m, 6).lines).toEqual(['2 of 3 topics completed']);
  });

  it('a roadmap linked to the Domain but not started there is still its step, offering Start', () => {
    const r = roadmap(31, 'Databricks path', [topic('Lakehouse basics')], { status_here: 'available' });
    const m = build(input({ members: [ADF], domainReads: { ...withRoadmaps(r), attempts: [] } }));
    expect(m.steps[0]).toMatchObject({ kind: 'domain-roadmap', id: 50, lines: [] });
    expect(m.steps[0].action).toMatchObject({ label: 'Start a roadmap', to: '/roadmaps/31', prepId: null });
  });

  it("a roadmap linked to no context is never the Domain's own: no Domain step", () => {
    const loose = roadmap(32, 'Loose definition', [topic('Anything')], { status_here: 'unassociated', enrolment_id: null });
    const m = build(input({ members: [ADF], domainReads: { ...withRoadmaps(loose), attempts: [] } }));
    expect(m.steps.map((x) => x.kind)).toEqual(['skill']);
  });

  it('in a single-preparation Domain, a loose roadmap never goes above its one step', () => {
    const loose = roadmap(32, 'Loose definition', [topic('Anything')], { status_here: 'unassociated', enrolment_id: null });
    const m = build(input({ members: [CCDAK], domainReads: { ...withRoadmaps(loose), attempts: [] } }));
    expect(m.steps).toHaveLength(1);
    expect(m.steps[0]).toMatchObject({ kind: 'certification', id: 4 });
  });
});

describe('Domain Home: unfinished sessions', () => {
  it('a mock older than three days is not Finish your mock: the ladder continues and the mock is under Pick up here with "Started <date>"', () => {
    // Noon UTC, and the expected day worked out in this machine's own zone: the test holds in any
    // time zone, not only near UTC (CP2 M6).
    const old = session(4, { started_at: '2026-12-07T12:00:00', resumable: false });
    const m = build(input({ members: [CCDAK], reads: { 4: { unfinished: [old] } } }));
    expect(stepOf(m, 4).action?.label).toBe('Take another mock');
    const item = m.pickUp.find((p) => p.key === `session:${old.session_id}`);
    const local = new Date(Date.UTC(2026, 11, 7, 12));
    expect(item?.lines).toContain(`Started ${local.getDate()} Dec 2026`);
    expect(item?.actionLabel).toBe('Continue');
  });

  it('a session with no recorded start is listed with no Started line and no since', () => {
    const undated = session(4, { started_at: null, resumable: false, time_allowed_seconds: 3600, seconds_remaining: null });
    const m = build(input({ members: [CCDAK], reads: { 4: { unfinished: [undated] } } }));
    const item = m.pickUp.find((p) => p.key === `session:${undated.session_id}`);
    expect(item?.lines.some((l) => l.startsWith('Started'))).toBe(false);
    expect(item?.since).toBeNull();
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
    expect(Object.keys(m).sort()).toEqual([
      'allEvidence', 'gaps', 'header', 'pathChecklist', 'pickUp', 'pickUpUnknown', 'proven', 'provenUnknown', 'recent',
      'recentUnknown', 'steps', 'study',
      'studyChecklist',
    ]);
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

// ---- Task 6: header, Study, gaps, Proven, Recent, checklists ----------------------------

const pin = (pack_id: string, version: number, over: Partial<SubjectContentPack> = {}): SubjectContentPack => ({
  pack_id, pack_version: version, latest_version: version, title: pack_id.toUpperCase(), chapter_count: 10,
  written_scenario_count: 4, source: 'own', ...over,
});
const evidence = (items: Partial<EvidenceItem>[]): EvidenceResponse => ({
  subject_id: null, counts: { activity: 0, completed: 0, demonstrated: 0, evidenced: 0 },
  items: items.map((x, i) => ({
    id: `e${i}`, source: 'learning_lab', kind: 'lab_stage', level: 'demonstrated', assessed_by: 'model', title: `Item ${i}`,
    demonstrates: null, basis: '', href: `/lab/adf/watermark`, at: ago(i * DAY), ref: {}, ...x,
  })),
});
const mock = (session_id: number, over: Partial<MockHistoryItem> = {}): MockHistoryItem => ({
  session_id, title: `Mock ${session_id}`, taken_at: ago(DAY), score_percentage: 70, passed: false, correct_count: 31,
  total_questions: 45, time_spent_seconds: 3000, ...over,
});
const sayIt = (id: number, ref: string, over: Partial<InterviewQuestion> = {}): InterviewQuestion => ({
  id, round_type: 'technical', question_text: `Question ${id}`, category: null, is_ai_generated: false,
  created_at: ago(DAY), source_ref: ref, ...over,
} as InterviewQuestion);

describe('Domain Home: the header', () => {
  it('header counts: active preparations, distinct guides in effect, distinct roadmaps with an active enrolment in the Domain or an active member', () => {
    const shared = roadmap(31, 'Shared', [topic('A')]);
    const m = build(input({
      domain: domain({ content_packs: [pin('databricks', 2, { source: undefined })] }),
      members: [skill(6, 'Data Platform', { content_packs: [pin('databricks', 1), pin('kafka', 2)] }), CCDAK],
      reads: {
        6: withRoadmaps(shared, roadmap(32, 'Own', [topic('B')])),
        4: withRoadmaps(shared, roadmap(33, 'Linked', [topic('C')], { status_here: 'available' })),
      },
      domainReads: { ...withRoadmaps(roadmap(34, 'Domain', [topic('D')])), attempts: [] },
    }));
    expect(m.header).toEqual({ preparations: 2, guides: 2, roadmaps: 3 });
  });

  it('a roadmaps read that has not answered leaves the roadmap count unknown, never a smaller number', () => {
    const m = build(input({ members: [CCDAK], reads: { 4: { roadmaps: 'failed' } } }));
    expect(m.header.roadmaps).toBeNull();
  });
});

describe('Domain Home: Study', () => {
  it("Study lists the Domain's pins first, then each skill's own pins, labelled with the skill", () => {
    const m = build(input({
      domain: domain({ content_packs: [pin('databricks', 2)] }),
      members: [skill(6, 'Data Platform', { content_packs: [pin('kafka', 1), pin('databricks', 2, { source: 'domain' })] })],
    }));
    expect(m.study.map((s) => [s.packId, s.owner, s.prepId, s.to])).toEqual([
      ['databricks', null, null, '/learn/guides/databricks'],
      ['kafka', 'Data Platform', 6, '/learn/guides/kafka'],
    ]);
  });

  it('a certification adds no guide of its own to Study or to the guide count', () => {
    const m = build(input({ members: [cert(4, 'CCDAK', { content_packs: [pin('kafka', 2, { source: 'domain' })] })] }));
    expect(m.study).toEqual([]);
    expect(m.header.guides).toBe(0);
  });

  it('a pack pinned by the Domain and by a skill is counted once', () => {
    const m = build(input({
      domain: domain({ content_packs: [pin('kafka', 2)] }),
      members: [skill(6, 'Streaming', { content_packs: [pin('kafka', 1)] })],
    }));
    expect(m.header.guides).toBe(1);
    expect(m.study.map((s) => [s.owner, s.version])).toEqual([[null, 2], ['Streaming', 1]]);
  });

  it('chapters read count only marks in the pinned version', () => {
    const reads = [
      { pack_id: 'kafka', pack_version: 2, chapter_id: 'c1', read_at: ago(DAY) },
      { pack_id: 'kafka', pack_version: 2, chapter_id: 'c2', read_at: ago(DAY) },
      { pack_id: 'kafka', pack_version: 1, chapter_id: 'c3', read_at: ago(DAY) },
    ];
    const m = build(input({
      domain: domain({ content_packs: [pin('kafka', 2, { chapter_count: 21 })] }),
      members: [ADF],
      domainReads: { roadmaps: [], details: {}, attempts: [], chapterReads: { 'kafka@2': reads } },
    }));
    expect(m.study[0]).toMatchObject({ chapters: 21, read: 2 });
    const unread = build(input({ domain: domain({ content_packs: [pin('kafka', 2)] }), members: [ADF] }));
    expect(unread.study[0].read).toBeNull();
  });

  it('a newer version offers "v<n> available · preview"', () => {
    const m = build(input({ domain: domain({ content_packs: [pin('kafka', 2, { latest_version: 3 })] }), members: [ADF] }));
    expect(m.study[0].preview).toEqual({ label: 'v3 available · preview', to: '/learn/guides/kafka?preview=3', prepId: null });
    const current = build(input({ domain: domain({ content_packs: [pin('kafka', 3, { latest_version: 3 })] }), members: [ADF] }));
    expect(current.study[0].preview).toBeNull();
  });
});

describe('Domain Home: gaps (D8)', () => {
  it('a certification reading no guide while a skill here pins one: Optional, pin that guide to the Domain', () => {
    const m = build(input({ members: [skill(6, 'Streaming', { content_packs: [pin('kafka', 2)] }), CCDAK] }));
    expect(m.gaps).toEqual([{
      level: 'Optional',
      text: 'CCDAK reads no guide, while Streaming pins KAFKA. Pin that guide to the Domain so CCDAK reads it too.',
      to: '/domains#domain-50', prepId: null,
    }]);
    const pinned = build(input({
      domain: domain({ content_packs: [pin('kafka', 2)] }),
      members: [skill(6, 'Streaming', { content_packs: [pin('kafka', 2)] }), CCDAK],
    }));
    expect(pinned.gaps).toEqual([]);
  });

  it('a skill with no guide and no roadmap: Needed', () => {
    const m = build(input({ members: [ADF] }));
    expect(m.gaps).toEqual([{ level: 'Needed', text: 'ADF has no guide and no roadmap.', to: '/roadmaps', prepId: 6 }]);
    const unknown = build(input({ members: [ADF], reads: { 6: { roadmaps: undefined } } }));
    expect(unknown.gaps).toEqual([]);
    const withRoadmap = build(input({ members: [ADF], reads: { 6: withRoadmaps(roadmap(11, 'R', [topic('A')])) } }));
    expect(withRoadmap.gaps).toEqual([]);
    const domainGuide = build(input({ members: [ADF], domain: domain({ content_packs: [pin('adf', 3)] }) }));
    expect(domainGuide.gaps).toEqual([]);
  });
});

describe('Domain Home: archived members (D3)', () => {
  it('an archived member counts nowhere', () => {
    const old = skill(9, 'Old Platform', { is_archived: true, content_packs: [pin('kafka', 1)] });
    const i = input({ members: [CCDAK], archivedMembers: [{ id: 9, name: 'Old Platform' }] });
    i.preparations.push({ id: 9, name: 'Old Platform', is_archived: true, learning_domain_id: 50 });
    i.reads[old.id] = {
      ...withRoadmaps(roadmap(91, 'Old', [topic('A', 'in_progress')])),
      evidence: evidence([{ level: 'evidenced' }]), mocks: [mock(901)],
    };
    const m = build(i);
    expect(m.header).toEqual({ preparations: 1, guides: 0, roadmaps: 0 });
    expect(m.study).toEqual([]);
    expect(m.proven).toEqual([]);
    expect(m.recent).toEqual([]);
    expect(JSON.stringify(m)).not.toContain('Old Platform');
  });

  it('a Domain whose members are all archived shows the set-up checklist and names them', () => {
    const m = build(input({ members: [], archivedMembers: [{ id: 9, name: 'Old Platform' }, { id: 8, name: 'Old Cert' }] }));
    expect(m.header.preparations).toBe(0);
    expect(m.steps).toEqual([]);
    expect(m.pathChecklist?.archived).toEqual({
      label: '2 archived preparations here: Old Platform, Old Cert. Restore one on My Preparations.',
      to: '/preparations', prepId: null,
    });
  });
});

describe('Domain Home: Proven', () => {
  it('Proven keeps only demonstrated and evidenced items, as the service labels them, strongest then newest, five at most', () => {
    const m = build(input({
      members: [CCDAK],
      reads: {
        4: {
          evidence: evidence([
            { id: 'a', level: 'demonstrated', at: ago(60) },
            { id: 'b', level: 'evidenced', at: ago(5 * DAY) },
            { id: 'c', level: 'completed', at: ago(1) },
            { id: 'd', level: 'activity', at: ago(1) },
            { id: 'e', level: 'demonstrated', at: ago(2 * DAY) },
            { id: 'f', level: 'evidenced', at: ago(DAY) },
            { id: 'g', level: 'demonstrated', at: null },
          ]),
        },
      },
      domainReads: { roadmaps: [], details: {}, attempts: [], evidence: evidence([{ id: 'h', level: 'demonstrated', at: ago(3 * DAY) }]) },
    }));
    expect(m.proven.map((p) => p.key)).toEqual(['s4:f', 's4:b', 's4:a', 's4:e', 'd50:h']);
  });

  it('each proven item names its owner, its date, who assessed it, and links through the owner', () => {
    const m = build(input({
      members: [CCDAK],
      reads: { 4: { evidence: evidence([{ id: 'mock:1', kind: 'mock_exam', assessed_by: 'exam', title: 'Mock 1', href: '/exam-review/1', at: ago(DAY) }]) } },
      domainReads: { roadmaps: [], details: {}, attempts: [], evidence: evidence([{ id: 'x', assessed_by: 'answer_key', href: '/scenarios/kafka/lag', at: ago(2 * DAY) }]) },
    }));
    expect(m.proven).toEqual([
      expect.objectContaining({ title: 'Mock 1', owner: 'CCDAK', at: ago(DAY), assessedBy: 'Marked by the exam', to: '/exam-review/1', prepId: 4 }),
      expect.objectContaining({ owner: 'Databricks', assessedBy: 'Checked against the answer key', to: '/scenarios/kafka/lag', prepId: null }),
    ]);
  });

  it('"All evidence" links one per owner', () => {
    const m = build(input({ members: [CCDAK, ADF] }));
    expect(m.allEvidence).toEqual([
      { label: 'All evidence: Databricks', to: '/evidence', prepId: null },
      { label: 'All evidence: CCDAK', to: '/evidence', prepId: 4 },
      { label: 'All evidence: ADF', to: '/evidence', prepId: 6 },
    ]);
  });
});

describe('Domain Home: Recent', () => {
  it('Recent lists mocks sat, topics started and completed, checks, Say-it answers, finished lab runs and recorded sittings, newest first, ten at most', () => {
    const started = topic('Partitions', 'in_progress', { started_at: ago(2 * 3600) });
    const done = topic('Offsets', 'completed', { started_at: ago(9 * DAY), completed_at: ago(3 * 3600) });
    const lab = [
      attempt('kb:6:keys:r1:predict', { subject_id: 6, challenge_id: 'kafka.lab.keys.predict', completed_at: ago(6 * 3600) }),
      attempt('kb:6:keys:r1:retrieve', { subject_id: 6, challenge_id: 'kafka.lab.keys.retrieve', completed_at: ago(5 * 3600) }),
    ];
    const m = build(input({
      members: [CCDAK, ADF],
      reads: {
        4: {
          mocks: [mock(801, { taken_at: ago(3600) })],
          sittings: [sitting({ sat_on: '2026-12-10', result: 'failed', created_at: ago(4 * 3600) })],
        },
        6: {
          ...withRoadmaps(roadmap(11, 'Kafka path', [started, done])),
          attempts: lab,
          evidence: evidence([{ id: 'c', kind: 'scenario_check', title: 'Consumer lag', correct: true, at: ago(7 * 3600) }]),
          sayIt: [sayIt(1, 'kafka@2/scenario/lag/lens/po', { created_at: ago(8 * 3600) })],
        },
      },
    }));
    expect(m.recent.map((r) => [r.kind, r.title, r.owner])).toEqual([
      ['mock', 'Sat Mock 801', 'CCDAK'],
      ['topic-started', 'Started Partitions', 'ADF'],
      ['topic-demonstrated', 'Completed Offsets', 'ADF'],
      ['sitting', 'Recorded a sitting: Not passed on 10 Dec 2026', 'CCDAK'],
      ['lab-run', 'Finished a run: Kafka Lab: ' + KAFKA_LAB.experiments.find((e) => e.slug === 'keys')!.title, 'ADF'],
      ['check', 'Answered a check: Consumer lag', 'ADF'],
      ['say-it', 'Saved a Say-it answer: Question 1', 'ADF'],
      ['topic-started', 'Started Offsets', 'ADF'],
    ]);
    expect(m.recent[0]).toMatchObject({ to: '/exam-review/801', prepId: 4 });
    const many = build(input({ members: [CCDAK], reads: { 4: { mocks: Array.from({ length: 14 }, (_, n) => mock(900 + n, { taken_at: ago(n * 60) })) } } }));
    expect(many.recent).toHaveLength(10);
    expect(many.recent[0].title).toBe('Sat Mock 900');
  });

  it('Recent never lists an import', () => {
    const imported = roadmap(12, 'Imported roadmap', [topic('Never started')], { created_at: ago(60), updated_at: ago(60) });
    const m = build(input({
      members: [ADF],
      reads: { 6: { ...withRoadmaps(imported), evidence: evidence([{ id: 'imp', kind: 'learning_attempt', level: 'activity', title: 'roadmap_imported', at: ago(30) }]) } },
    }));
    expect(m.recent).toEqual([]);
  });
});

describe('Domain Home: checklists', () => {
  it('with no preparations the path is a set-up checklist', () => {
    const m = build(input({ members: [] }));
    expect(m.pathChecklist).toEqual({
      items: [
        { label: 'Put a preparation in this Domain', to: '/domains#domain-50', prepId: null },
        { label: 'Create a preparation', to: '/preparations/new', prepId: null },
      ],
      archived: null,
    });
    expect(build(input({ members: [CCDAK] })).pathChecklist).toBeNull();
  });

  it('with no guide and no roadmap anywhere Study is a checklist that lists PrepBench\'s guides and says when none is about the Domain', () => {
    const catalogue = [
      { pack_id: 'kafka', latest_version: 3, title: 'Apache Kafka', summary: '', chapter_count: 8, scenario_count: 3, written_scenario_count: 0 },
      { pack_id: 'empty', latest_version: 1, title: 'Scenarios only', summary: '', chapter_count: 0, scenario_count: 2, written_scenario_count: 2 },
    ];
    const m = build(input({ members: [CCDAK], catalogue, domain: domain({ name: 'Agile' }) }));
    expect(m.studyChecklist).toEqual({
      guides: [{ packId: 'kafka', title: 'Apache Kafka', to: '/learn/guides/kafka', prepId: null }],
      note: 'If none of these is about Agile, PrepBench has no guide for it yet.',
      to: '/domains#domain-50', prepId: null,
    });
    const hasRoadmap = build(input({ members: [CCDAK], catalogue, reads: { 4: withRoadmaps(roadmap(21, 'R', [topic('A')])) } }));
    expect(hasRoadmap.studyChecklist).toBeNull();
    const unknownRoadmaps = build(input({ members: [CCDAK], catalogue, reads: { 4: { roadmaps: 'failed' } } }));
    expect(unknownRoadmaps.studyChecklist).toBeNull();
  });
});

describe('Domain Home: what failed or is loading is said, never dropped (deferred findings)', () => {
  // CP2 M1 / audit M4: a failed read of the Domain's roadmaps dropped its step without a word.
  it("a failed read of the Domain's roadmaps puts a line on the path", () => {
    const m = build(input({ members: [CCDAK], domainReads: { roadmaps: 'failed', details: {}, attempts: [] } }));
    const own = m.steps.find((s) => s.kind === 'domain-roadmap');
    expect(own).toMatchObject({ action: null, lines: ["Couldn't read its roadmaps, so its next step isn't shown."] });
    const loading = build(input({ members: [CCDAK], domainReads: { roadmaps: undefined, details: {}, attempts: [] } }));
    expect(loading.steps.some((s) => s.kind === 'domain-roadmap')).toBe(false);
  });

  // Audit M3: a half-answered scenario vanished, unmarked, when its pack couldn't be read.
  it("a scenario with answered checks whose pack can't be read marks its owner unknown", () => {
    const answered = attempt('s6:kafka@2:lag:check-0', {
      subject_id: 6, challenge_id: 'kafka/lag/check/0', scenario_fingerprint: 'pack_version=2', completed_at: ago(DAY),
    });
    const m = build(input({ members: [KAFKA_READER], reads: { 6: { attempts: [answered] } }, packDetails: { 'kafka@2': 'failed' } }));
    expect(m.pickUp).toEqual([]);
    expect(m.pickUpUnknown).toEqual(['ADF']);
  });

  // Audit M5: Proven and Recent disappeared when their reads failed.
  it('names whose evidence and recent work could not be read', () => {
    const m = build(input({
      members: [CCDAK, ADF],
      reads: { 4: { evidence: 'failed', mocks: [] }, 6: { evidence: evidence([]), sayIt: 'failed' } },
      domainReads: { roadmaps: [], details: {}, attempts: [], evidence: evidence([]) },
    }));
    expect(m.provenUnknown).toEqual(['CCDAK']);
    expect(m.recentUnknown).toEqual(['CCDAK', 'ADF']);
  });

  // Audit M6: the Study checklist said "Couldn't read" while the catalogue was still loading.
  it("keeps the Study checklist's guides loading apart from failed", () => {
    expect(build(input({ members: [CCDAK], catalogue: undefined })).studyChecklist?.guides).toBe('loading');
    expect(build(input({ members: [CCDAK], catalogue: 'failed' })).studyChecklist?.guides).toBe('failed');
  });
});

describe('Domain Home: wording and order (deferred findings)', () => {
  // I1/I2 review M2.
  it('a one-topic roadmap reads "1 of 1 topic completed"', () => {
    const r = roadmap(11, 'One', [topic('A', 'completed')]);
    expect(stepOf(build(input({ members: [ADF], reads: { 6: withRoadmaps(r) } })), 6).lines).toContain('1 of 1 topic completed');
  });

  // CP2 M3: the newest mock is the newest by its start, whatever order the server sent.
  it('Finish your mock opens the newest resumable mock even when the read lists an older one first', () => {
    const older = session(4, { session_id: 31, started_at: ago(2 * DAY), resumable: true });
    const newer = session(4, { session_id: 32, started_at: ago(3600), resumable: true });
    const step = stepOf(build(input({ members: [CCDAK], reads: { 4: { unfinished: [older, newer] } } })), 4);
    expect(step.actionKey).toBe('session:32');
  });

  // CP2 M5: open Lakehouse challenges each say which challenge they are.
  it("an open Lakehouse challenge is titled by its challenge", () => {
    const lk = attempt('lk:6:semiconductor-v1@1:w', { subject_id: 6, challenge_id: WATERMARK_CHALLENGE.id });
    const m = build(input({ members: [KAFKA_READER], reads: { 6: { attempts: [lk] } } }));
    expect(m.pickUp[0].title).toBe(`Lakehouse Lab: ${WATERMARK_CHALLENGE.title}`);
  });
});
