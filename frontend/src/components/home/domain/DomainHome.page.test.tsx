// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@mui/material';
import { DomainHome } from '../DomainHome';
import { buildTheme } from '../../../theme/theme';
import { withActive } from '../../../test/activeContext';
import { api, readCount, resetDomainHomeApi } from '../../../test/domainHomeApi';
import { NOW, ago, cert, domain, roadmap, session, sitting, skill, topic } from '../../../services/domainHome/fixtures';
import { UNASSIGNED_CAPABILITIES } from '../../../services/capabilities';
import type { LearningDomain, Subject } from '../../../types/subject';

vi.mock('../../../services/api', async () => (await import('../../../test/domainHomeApi')).apiModule);

const state: { prep: Record<string, unknown> } = { prep: {} };
vi.mock('../../../context/PreparationContext', () => ({ usePreparation: () => withActive(state.prep) }));

const theme = buildTheme({ mode: 'light', textSize: 'standard', reduceMotion: 'always' });
const trackOf = (s: Subject, position: number) => ({ id: s.id, name: s.name, kind: s.kind, is_archived: s.is_archived, position });

function setup(members: Subject[], archived: Subject[] = [], over: Partial<LearningDomain> = {}) {
  const d = domain({ tracks: [...members, ...archived].map(trackOf), ...over });
  const refresh = vi.fn().mockResolvedValue(undefined);
  state.prep = {
    provided: true, context: { kind: 'domain', id: d.id }, selected: null, selectedId: null, prepState: 'none',
    preparations: [...members, ...archived], domains: [d], refresh,
  };
  render(
    <ThemeProvider theme={theme}>
      <MemoryRouter>
        <DomainHome domain={d} tracks={members} archived={archived} capabilities={UNASSIGNED_CAPABILITIES} />
      </MemoryRouter>
    </ThemeProvider>,
  );
  return { d, refresh };
}

const CCDAK = () => cert(4, 'CCDAK');
const PLATFORM = () => skill(6, 'Platform');
/** Platform with the ADF guide as its own pin (a skill's own pin: the lab is its own, Domains decision 6). */
const PLATFORM_ADF = () => skill(6, 'Platform', {
  content_packs: [{ pack_id: 'adf', pack_version: 3, latest_version: 3, title: 'Azure Data Factory', chapter_count: 23, written_scenario_count: 18, source: 'own' }],
} as Partial<Subject>);
const region = (name: string) => screen.getByRole('region', { name });
const SECTIONS = ['Your path', 'Pick up here', 'Study', 'Proven', 'Recent'];
const evidence = (id: string, title: string) => ({
  id, source: 'attempt', kind: 'scenario', level: 'demonstrated', assessed_by: 'model', title, demonstrates: null,
  basis: 'x', href: `/evidence?item=${id}`, at: ago(3600), ref: {},
});
const settledAll = async () => waitFor(() => {
  for (const r of screen.getAllByRole('region')) expect(r).toHaveAttribute('aria-busy', 'false');
});
/** Lets every answered read land, with fake timers. */
const flush = async () => { for (let i = 0; i < 5; i += 1) await act(async () => { await vi.advanceTimersByTimeAsync(0); }); };

beforeEach(() => resetDomainHomeApi());
afterEach(() => vi.useRealTimers());

describe('Domain Home, the page', () => {
  it("a skill's card shows its own roadmap's progress, and a loose roadmap is no Domain card", async () => {
    const own = roadmap(11, 'Platform roadmap', [topic('Workspaces', 'completed'), topic('Clusters', 'in_progress'), topic('Jobs')]);
    const loose = roadmap(32, 'Loose definition', [topic('Anything')], { status_here: 'unassociated', enrolment_id: null });
    api.getScopedRoadmaps.mockImplementation((scope: unknown) => Promise.resolve(scope === 6 ? [own.summary] : [loose.summary]));
    api.getRoadmap.mockImplementation((id: number) => Promise.resolve(id === 11 ? own.detail : loose.detail));
    setup([PLATFORM()]);
    await settledAll();
    const path = region('Your path');
    expect(within(path).getAllByRole('article')).toHaveLength(1);
    expect(within(path).queryByText("The Domain's own roadmap")).toBeNull();
    expect(within(within(path).getByRole('article', { name: 'Platform' })).getByText('1 of 3 topics completed')).toBeInTheDocument();
  });

  it('a started roadmap with no topics reads "No topics yet"; one whose detail failed shows no count it lacks', async () => {
    const KAFKA = skill(7, 'Kafka');
    const empty = roadmap(11, 'Empty roadmap', []);
    const unread = roadmap(12, 'Kafka roadmap', []);
    api.getScopedRoadmaps.mockImplementation((scope: unknown) => Promise.resolve(scope === 6 ? [empty.summary] : scope === 7 ? [unread.summary] : []));
    api.getRoadmap.mockImplementation((id: number) => (id === 11 ? Promise.resolve(empty.detail) : Promise.reject(new Error('offline'))));
    setup([PLATFORM(), KAFKA]);
    await settledAll();
    const path = region('Your path');
    expect(within(within(path).getByRole('article', { name: 'Platform' })).getByText('No topics yet')).toBeInTheDocument();
    const kafka = within(path).getByRole('article', { name: 'Kafka' });
    expect(within(kafka).getByText("Couldn't read its roadmap, so its next step isn't shown.")).toBeInTheDocument();
    expect(within(kafka).queryByText('No topics yet')).toBeNull();
    expect(within(kafka).queryByText(/topics completed/)).toBeNull();
  });

  it('renders Your path, Pick up here, Study, Proven and Recent, with Recent collapsed', async () => {
    api.getUnfinishedSessions.mockImplementation((id: number) => Promise.resolve(id === 6 ? [session(6, { session_kind: 'drill', title: 'Drill 1' })] : []));
    api.getEvidence.mockImplementation((scope: unknown) => Promise.resolve({
      subject_id: null, counts: {}, items: scope === 4 ? [evidence('e1', 'Rebalancing explained')] : [],
    }));
    api.getSittings.mockResolvedValue([sitting({ subject_id: 4, result: 'failed', sat_on: '2026-03-02' })]);
    setup([CCDAK(), PLATFORM()], [], { content_packs: [{ pack_id: 'kafka', pack_version: 2, latest_version: 2, title: 'Apache Kafka', chapter_count: 21 }] });
    await settledAll();
    for (const name of SECTIONS) expect(region(name)).toBeInTheDocument();
    const toggle = within(region('Recent')).getByRole('button', { name: /^Show recent activity \(\d+\)$/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText(/^Recorded a sitting/)).toBeNull();
    fireEvent.click(toggle);
    expect(screen.getByText(/^Recorded a sitting: Not passed on 2 Mar 2026/)).toBeInTheDocument();
  });

  it("every action is a link that carries the preparation; the Domain's own items carry none", async () => {
    setup([CCDAK(), PLATFORM()], [], { content_packs: [{ pack_id: 'kafka', pack_version: 2, latest_version: 2, title: 'Apache Kafka', chapter_count: 21 }] });
    await settledAll();
    const path = region('Your path');
    const links = within(path).getAllByRole('link');
    expect(links.length).toBeGreaterThan(0);
    for (const l of links) expect(l.getAttribute('href'), l.textContent ?? '').toMatch(/[?&]prep=(4|6)\b/);
    const ccdak = within(path).getByRole('article', { name: 'CCDAK' });
    for (const l of within(ccdak).getAllByRole('link')) expect(l.getAttribute('href')).toMatch(/prep=4\b/);
    const guide = within(region('Study')).getByRole('link', { name: 'Apache Kafka' });
    expect(guide.getAttribute('href')).toBe('/learn/guides/kafka');
    expect(screen.getByRole('link', { name: 'Domain settings' }).getAttribute('href')).toBe('/domains#domain-50');
  });

  it("a skill's own pinned guide links its lab under that skill, never as the Domain's", async () => {
    setup([PLATFORM_ADF()], [], { content_packs: [{ pack_id: 'kafka', pack_version: 2, latest_version: 2, title: 'Apache Kafka', chapter_count: 21 }] });
    await settledAll();
    const study = region('Study');
    expect(within(study).getByRole('link', { name: 'Behaviour Lab, opens Platform' })).toHaveAttribute('href', '/lab/adf?prep=6');
    // The Domain's lab links follow the Domain's own status (none here), never the skill's.
    expect(within(study).queryByRole('link', { name: 'Kafka Lab' })).toBeNull();
    expect(within(study).queryByRole('link', { name: 'Behaviour Lab' })).toBeNull();
  });

  it('Open <name> opens the Preparation Home', async () => {
    setup([CCDAK(), PLATFORM()]);
    await settledAll();
    expect(screen.getByRole('link', { name: 'Open CCDAK' })).toHaveAttribute('href', '/?prep=4');
    expect(screen.getByRole('link', { name: 'Open Platform' })).toHaveAttribute('href', '/?prep=6');
  });

  it("the You-are-here step's action is the page's one ink button", async () => {
    setup([CCDAK(), PLATFORM()]);
    await settledAll();
    const ink = document.querySelectorAll('.MuiButton-colorInk');
    expect(ink).toHaveLength(1);
    const here = within(region('Your path')).getByText('You are here').closest('article');
    expect(here).not.toBeNull();
    expect(here!.contains(ink[0])).toBe(true);
  });

  it('a sitting saved from the dialog appears in the history, and a corrected one is struck through with "corrected on"', async () => {
    const first = sitting({ subject_id: 4, sat_on: '2026-03-01', result: 'passed' });
    api.getSittings.mockResolvedValue([first]);
    api.recordSitting.mockImplementation(() => {
      api.getSittings.mockResolvedValue([
        { ...first, effective: false, superseded_by_id: 99, corrected_on: '2026-12-17' },
        sitting({ id: 99, subject_id: 4, sat_on: '2026-03-02', result: 'failed', supersedes_id: first.id }),
      ]);
      return Promise.resolve({ id: 99 });
    });
    setup([CCDAK()]);
    await settledAll();
    const card = within(region('Your path')).getByRole('article', { name: 'CCDAK' });
    fireEvent.click(within(card).getByRole('button', { name: /^Correct this entry/ }));
    fireEvent.change(screen.getByLabelText('Date sat'), { target: { value: '2026-03-02' } });
    fireEvent.click(screen.getByLabelText('Not passed'));
    fireEvent.click(screen.getByRole('button', { name: 'Save sitting' }));
    await waitFor(() => expect(api.recordSitting).toHaveBeenCalledWith(4, expect.objectContaining({ supersedes_id: first.id })));
    expect(await screen.findByText('Sat 2 Mar 2026: Not passed')).toBeInTheDocument();
    const struck = document.querySelector('del');
    expect(struck?.textContent).toBe('Sat 1 Mar 2026: Passed');
    expect(struck?.parentElement?.textContent).toContain('corrected on 17 Dec 2026');
    // Audit M10: the corrected entry's button is gone, so focus goes to Record a sitting, not the page.
    await waitFor(() => expect(within(card).getByRole('button', { name: 'Record a sitting' })).toHaveFocus());
  });

  it("Domain settings links to the Domain's panel on the Domains screen", async () => {
    setup([CCDAK()]);
    await settledAll();
    expect(screen.getByRole('link', { name: 'Domain settings' })).toHaveAttribute('href', '/domains#domain-50');
  });

  it('a Domain with no preparations shows the set-up checklist and no path', async () => {
    setup([]);
    await settledAll();
    const path = region('Your path');
    expect(within(path).queryAllByRole('article')).toHaveLength(0);
    expect(within(path).getByRole('link', { name: 'Put a preparation in this Domain' })).toHaveAttribute('href', '/domains#domain-50');
    expect(within(path).getByRole('link', { name: 'Create a preparation' })).toHaveAttribute('href', '/preparations/new');
  });

  it('a Domain whose only members are archived shows the checklist and names them, with no path and no Change order', async () => {
    setup([], [skill(7, 'Old A', { is_archived: true }), skill(8, 'Old B', { is_archived: true })]);
    await settledAll();
    const path = region('Your path');
    expect(within(path).queryAllByRole('article')).toHaveLength(0);
    expect(within(path).getByText(/2 archived preparations here: Old A, Old B\./)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Change order' })).toBeNull();
  });

  it('the five section regions are there from the first paint, each named by its heading, with aria-busy true', () => {
    for (const f of Object.values(api)) f.mockReturnValue(new Promise(() => {}));
    setup([CCDAK(), PLATFORM()]);
    for (const name of SECTIONS) {
      const r = region(name);
      expect(within(r).getByRole('heading', { level: 2, name })).toBeInTheDocument();
      expect(r).toHaveAttribute('aria-busy', 'true');
    }
  });

  it('every section region reports aria-busy false once settled, and an empty one is removed only then', async () => {
    // The member's evidence and the Domain's: both held until the test answers them.
    const answers: ((v: unknown) => void)[] = [];
    api.getEvidence.mockImplementation(() => new Promise((r) => { answers.push(r); }));
    setup([CCDAK()]);
    await waitFor(() => expect(region('Your path')).toHaveAttribute('aria-busy', 'false'));
    expect(region('Proven')).toHaveAttribute('aria-busy', 'true');
    expect(answers).toHaveLength(2);
    await act(async () => { for (const answer of answers) answer({ subject_id: null, counts: {}, items: [] }); });
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Proven' })).toBeNull());
    await settledAll();
    expect(screen.queryByRole('region', { name: 'Recent' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Pick up here' })).toBeNull();
  });

  it('Change order is shown with one active and one archived member, and hidden when every member is archived', async () => {
    setup([CCDAK()], [skill(8, 'Old B', { is_archived: true })]);
    await settledAll();
    expect(screen.getByRole('button', { name: 'Change order' })).toBeInTheDocument();
    cleanup();
    setup([], [skill(7, 'Old A', { is_archived: true }), skill(8, 'Old B', { is_archived: true })]);
    await settledAll();
    expect(screen.queryByRole('button', { name: 'Change order' })).toBeNull();
  });

  it('a timed-out session\'s action reads Submit saved answers and the item states that opening it asks before submitting, with the saved-answer count', async () => {
    api.getUnfinishedSessions.mockImplementation((id: number) => Promise.resolve(id === 6
      ? [session(6, { session_kind: 'drill', title: 'Drill 3', time_allowed_seconds: 600, time_up: true, answered: 5 })] : []));
    setup([CCDAK(), PLATFORM()]);
    await settledAll();
    const pick = region('Pick up here');
    const action = within(pick).getByRole('link', { name: 'Submit saved answers' });
    expect(action.getAttribute('href')).toMatch(/^\/exam\/\d+\?.*timeUp=ask/);
    expect(within(pick).getByText(/opening it asks before it submits the 5 answers already saved on the server\.$/)).toBeInTheDocument();
  });

  it('a timed session that runs out while Domain Home is open turns into Submit saved answers at its deadline, with no reload and no request', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(NOW);
    api.getUnfinishedSessions.mockImplementation((id: number) => Promise.resolve(id === 4
      ? [
        session(4, { title: 'Mock A', session_kind: 'mock', time_allowed_seconds: 5400, started_at: ago(60) }),
        session(4, { title: 'Mock B', session_kind: 'mock', resumable: false, time_allowed_seconds: 600, started_at: ago(570), answered: 7 }),
      ] : []));
    setup([CCDAK()]);
    await flush();
    const pick = region('Pick up here');
    expect(within(pick).getByRole('link', { name: 'Continue' })).toBeInTheDocument();
    const reads = readCount();
    await act(async () => { await vi.advanceTimersByTimeAsync(29_000); });
    expect(within(pick).getByRole('link', { name: 'Continue' })).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
    expect(within(pick).getByRole('link', { name: 'Submit saved answers' })).toBeInTheDocument();
    expect(within(pick).getByText(/submits the 7 answers already saved on the server, and it counts as a mock\.$/)).toBeInTheDocument();
    expect(readCount()).toBe(reads);
  });

  it("a resumable mock that runs out while Domain Home is open changes the ladder's action to Submit your timed-out mock", async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(NOW);
    api.getUnfinishedSessions.mockImplementation((id: number) => Promise.resolve(id === 4
      ? [session(4, { title: 'Mock A', session_kind: 'mock', time_allowed_seconds: 600, started_at: ago(570) })] : []));
    setup([CCDAK()]);
    await flush();
    const card = within(region('Your path')).getByRole('article', { name: 'CCDAK' });
    expect(within(card).getByRole('link', { name: 'Finish your mock' })).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    expect(within(card).getByRole('link', { name: 'Submit your timed-out mock' })).toBeInTheDocument();
  });

  it('returning to the page re-checks the clock', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(NOW);
    api.getUnfinishedSessions.mockImplementation((id: number) => Promise.resolve(id === 6
      ? [session(6, { session_kind: 'drill', title: 'Drill 4', time_allowed_seconds: 600, started_at: ago(570) })] : []));
    setup([CCDAK(), PLATFORM()]);
    await flush();
    const pick = region('Pick up here');
    expect(within(pick).getByRole('link', { name: 'Continue' })).toBeInTheDocument();
    vi.setSystemTime(NOW + 31_000);
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(within(pick).getByRole('link', { name: 'Submit saved answers' })).toBeInTheDocument();
  });

  it('a session the server says is out of time turns timed out on the page, and the page says so', async () => {
    const drill = session(6, { session_kind: 'drill', title: 'Drill 5', time_allowed_seconds: 3600, started_at: new Date(Date.now() - 60_000).toISOString().slice(0, 19), answered: 2 });
    api.getUnfinishedSessions.mockImplementation((id: number) => Promise.resolve(id === 6 ? [drill] : []));
    api.getExamDetails.mockResolvedValue({ status: 'in_progress', time_up: true, start_time: drill.started_at, time_allowed_seconds: 3600 });
    setup([CCDAK(), PLATFORM()]);
    await settledAll();
    const pick = region('Pick up here');
    fireEvent.click(within(pick).getByRole('link', { name: 'Continue' }));
    expect(await within(pick).findByRole('link', { name: 'Submit saved answers' })).toBeInTheDocument();
    expect(await screen.findByText('Time ran out on Drill 5. Nothing was submitted.')).toBeInTheDocument();
  });

  it('no percentage, readiness or mock score across preparations appears', async () => {
    setup([CCDAK(), cert(5, 'CKA', { readiness: { state: 'ready', mock_count: 3, recent_scores: [91, 93], is_stale: false, domains: [], blockers: [] } }), PLATFORM()]);
    await settledAll();
    const text = document.body.textContent ?? '';
    expect(text).not.toMatch(/%/);
    expect(text).not.toMatch(/Domain readiness/i);
  });
});
