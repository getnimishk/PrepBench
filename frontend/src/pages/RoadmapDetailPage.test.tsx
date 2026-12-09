// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { startedIn } from '../test/fixtures/roadmapContext';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { RoadmapDetailPage } from './RoadmapDetailPage';
import { RoadmapDetail, RoadmapResource, RoadmapSchedule, RoadmapSheet, RoadmapTopic } from '../types/roadmap';

const mockGetRoadmap = vi.fn();
const mockGetRoadmapSchedule = vi.fn();
const mockUpdateRoadmapTopic = vi.fn();
const mockUpdateRoadmap = vi.fn();
const mockUpdateRoadmapResource = vi.fn();

vi.mock('../services/api', () => ({
  getRoadmap: (...args: any[]) => mockGetRoadmap(...args),
  getRoadmapSchedule: (...args: any[]) => mockGetRoadmapSchedule(...args),
  updateTopicProgress: (...args: any[]) => mockUpdateRoadmapTopic(...args),
  setRoadmapPlanDates: (...args: any[]) => mockUpdateRoadmap(...args),
  updateRoadmapResource: (...args: any[]) => mockUpdateRoadmapResource(...args),
}));

function makeTopic(id: number, overrides: Partial<RoadmapTopic> = {}): RoadmapTopic {
  return {
    id,
    roadmap_id: 1,
    phase_id: 1,
    order_index: id,
    title: `Topic ${id}`,
    learning_objective: null,
    success_criteria: null,
    estimated_hours: 3,
    status: 'not_started',
    progress_percentage: 0,
    started_at: null,
    completed_at: null,
    evidence_notes: null,
    ...overrides,
  };
}

function makeDetail(overrides: Partial<RoadmapDetail> = {}): RoadmapDetail {
  return {
    id: 1,
    title: 'Apache Kafka Mastery',
    description: null,
    source_filename: 'kafka.xlsx',
    start_date: '2026-01-01',
    weekly_hours_budget: 10,
    ...startedIn(1),
    created_at: '2026-01-01T00:00:00',
    updated_at: '2026-01-01T00:00:00',
    progress: {
      total_topics: 2,
      not_started_count: 1,
      in_progress_count: 0,
      completed_count: 1,
      skipped_count: 0,
      completion_percentage: 50,
      hours_percentage: 50,
      total_estimated_hours: 6,
      completed_estimated_hours: 3,
    },
    phases: [
      {
        id: 1, roadmap_id: 1, name: 'Core Foundations', order_index: 0,
        topics: [makeTopic(1, { status: 'completed', progress_percentage: 100 }), makeTopic(2)],
      },
    ],
    resources: [],
    sheets: [{ name: 'Kafka Syllabus', kind: 'syllabus' }],
    ...overrides,
  };
}

function makeResource(id: number, title: string, purpose: RoadmapResource['purpose'] = 'reference'): RoadmapResource {
  return {
    id, roadmap_id: 1, title, order_index: id, purpose,
    columns: [`${title} column`], rows: [[`${title} cell`]],
  };
}

/** A workbook with a syllabus, a tracker and two reference sheets, over two phases. */
function makeMultiSheet(sheets?: RoadmapSheet[]): RoadmapDetail {
  return makeDetail({
    phases: [
      { id: 1, roadmap_id: 1, name: 'Phase A', order_index: 0, topics: [makeTopic(1, { phase_id: 1 })] },
      { id: 2, roadmap_id: 1, name: 'Phase B', order_index: 1, topics: [makeTopic(3, { phase_id: 2 })] },
    ],
    resources: [makeResource(11, 'Commands'), makeResource(12, 'Glossary')],
    sheets: sheets ?? [
      { name: 'Master Syllabus', kind: 'syllabus' },
      { name: 'Progress Tracker', kind: 'tracker' },
      { name: 'Commands', kind: 'resource', resource_id: 11 },
      { name: 'Glossary', kind: 'resource', resource_id: 12 },
    ],
  });
}

const tabNames = () => screen.getAllByRole('tab').map((t) => t.textContent);

function makeSchedule(overrides: Partial<RoadmapSchedule> = {}): RoadmapSchedule {
  return {
    schedule_available: true,
    reason: null,
    start_date: '2026-01-01',
    weekly_hours_budget: 10,
    projected_end_date: '2026-02-15',
    unschedulable_topic_count: 0,
    items: [
      { topic_id: 1, phase_id: 1, phase_name: 'Core Foundations', title: 'Topic 1', status: 'completed', estimated_hours: 3, schedule_status: 'actual', start: '2026-01-01', end: '2026-01-03' },
      { topic_id: 2, phase_id: 1, phase_name: 'Core Foundations', title: 'Topic 2', status: 'not_started', estimated_hours: 3, schedule_status: 'projected', start: '2026-01-04', end: '2026-01-06' },
    ],
    phases: [
      { phase_id: 1, phase_name: 'Core Foundations', start: '2026-01-01', end: '2026-01-06', schedule_status: 'projected' },
    ],
    ...overrides,
  };
}

function renderPage(entry = '/roadmaps/1') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/roadmaps/:roadmapId" element={<RoadmapDetailPage />} />
        <Route path="/roadmaps" element={<div>Roadmap List Page</div>} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockGetRoadmap.mockResolvedValue(makeDetail());
  mockGetRoadmapSchedule.mockResolvedValue(makeSchedule());
});

describe('RoadmapDetailPage', () => {
  it('renders the table view with phases and topics by default', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText('Apache Kafka Mastery')).toBeInTheDocument());
    expect(screen.getByText('Core Foundations')).toBeInTheDocument();
    expect(screen.getByText('Topic 1')).toBeInTheDocument();
    // Topic 2 is the recommended next topic: once in the learning-path panel, once in the table.
    expect(screen.getAllByText('Topic 2')).toHaveLength(2);
    expect(screen.getByRole('region', { name: 'Your learning path' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Start next topic/ })).toHaveAttribute('href', '/roadmaps/1/topics/2');
  });

  it('resumes an in-progress topic in a later phase ahead of an unstarted earlier one', async () => {
    mockGetRoadmap.mockResolvedValue(makeDetail({
      phases: [
        { id: 1, roadmap_id: 1, name: 'Phase A', order_index: 0, topics: [makeTopic(1, { phase_id: 1 })] },
        { id: 2, roadmap_id: 1, name: 'Phase B', order_index: 1, topics: [makeTopic(3, { phase_id: 2, status: 'in_progress' })] },
      ],
    }));
    renderPage();
    const hero = await screen.findByRole('region', { name: 'Your learning path' });
    expect(within(hero).getByRole('link', { name: /Resume learning/ })).toHaveAttribute('href', '/roadmaps/1/topics/3');
    expect(within(hero).getByText(/Phase B/)).toBeInTheDocument();
  });

  it('offers no start action when every topic is completed or skipped', async () => {
    mockGetRoadmap.mockResolvedValue(makeDetail({
      phases: [{ id: 1, roadmap_id: 1, name: 'Phase A', order_index: 0, topics: [makeTopic(1, { phase_id: 1, status: 'completed' }), makeTopic(2, { phase_id: 1, status: 'skipped' })] }],
    }));
    renderPage();
    const hero = await screen.findByRole('region', { name: 'Your learning path' });
    expect(within(hero).queryByRole('link', { name: /Start next topic|Resume learning/ })).not.toBeInTheDocument();
    expect(within(hero).getByRole('link', { name: 'Review roadmap' })).toHaveAttribute('href', '/roadmaps/1/edit');
    expect(within(hero).getByRole('heading', { name: 'Roadmap topics complete', level: 3 })).toBeInTheDocument();
  });

  it('does not call a roadmap with no topics complete', async () => {
    mockGetRoadmap.mockResolvedValue(makeDetail({
      phases: [{ id: 1, roadmap_id: 1, name: 'Phase A', order_index: 0, topics: [] }],
    }));
    renderPage();
    const hero = await screen.findByRole('region', { name: 'Your learning path' });
    expect(within(hero).getByRole('heading', { name: 'No topics yet', level: 3 })).toBeInTheDocument();
    expect(within(hero).queryByText(/complete/i)).not.toBeInTheDocument();
    expect(within(hero).getByRole('link', { name: 'Add topics' })).toHaveAttribute('href', '/roadmaps/1/edit');
  });

  it('names the next topic in a heading below the section heading', async () => {
    renderPage();
    const hero = await screen.findByRole('region', { name: 'Your learning path' });
    expect(within(hero).getByRole('heading', { name: 'Your learning path', level: 2 })).toBeInTheDocument();
    expect(within(hero).getByRole('heading', { name: 'Topic 2', level: 3 })).toBeInTheDocument();
  });

  it('updates a topic status and refreshes progress without a full reload', async () => {
    const user = userEvent.setup();
    mockUpdateRoadmapTopic.mockResolvedValue(makeTopic(2, { status: 'in_progress' }));
    renderPage();

    await waitFor(() => expect(screen.getAllByText('Topic 2').length).toBeGreaterThan(0));

    mockGetRoadmap.mockResolvedValue(makeDetail({
      progress: { ...makeDetail().progress, not_started_count: 0, in_progress_count: 1 },
    }));

    // In progress, not Completed: a topic is completed by demonstrating it, so
    // the dropdown no longer offers that. The behaviour under test is the same
    // -- a status change moves the progress line without a page reload.
    await user.click(screen.getByLabelText('Status for Topic 2'));
    await user.click(await screen.findByRole('option', { name: 'In progress' }));

    await waitFor(() => {
      expect(mockUpdateRoadmapTopic).toHaveBeenCalledWith(1, 7001, 2, { status: 'in_progress' }, null);
    });
    await waitFor(() => expect(screen.getByText(/1 in progress/)).toBeInTheDocument());
  });

  it('does not let a topic be completed from the dropdown', async () => {
    const user = userEvent.setup();
    renderPage();
    await waitFor(() => expect(screen.getAllByText('Topic 2').length).toBeGreaterThan(0));

    await user.click(screen.getByLabelText('Status for Topic 2'));
    const completed = await screen.findByRole('option', { name: /demonstrate the topic to complete it/ });

    // Visible, with the reason -- and not selectable.
    expect(completed).toHaveAttribute('aria-disabled', 'true');
    expect(mockUpdateRoadmapTopic).not.toHaveBeenCalled();
  });

  it('switches to the journey view and marks the current phase', async () => {
    const user = userEvent.setup();
    renderPage();
    await waitFor(() => expect(screen.getByText('Apache Kafka Mastery')).toBeInTheDocument());

    await user.click(screen.getByRole('tab', { name: 'Phase overview' }));
    await waitFor(() => expect(screen.getByText('You are here')).toBeInTheDocument());
    expect(screen.getAllByText('1 / 2').length).toBeGreaterThan(0);
  });

  it('renders the gantt with a projected finish date', async () => {
    const user = userEvent.setup();
    renderPage();
    await waitFor(() => expect(screen.getByText('Apache Kafka Mastery')).toBeInTheDocument());

    await user.click(screen.getByRole('tab', { name: /schedule/i }));
    await waitFor(() => expect(screen.getByText(/Projected finish: 2026-02-15/)).toBeInTheDocument());
    expect(screen.getByText('Completed (actual dates)')).toBeInTheDocument();
  });

  it('explains why the schedule is unavailable instead of drawing an empty chart', async () => {
    const user = userEvent.setup();
    mockGetRoadmapSchedule.mockResolvedValue(makeSchedule({
      schedule_available: false,
      reason: 'no_weekly_budget',
      projected_end_date: null,
      items: [],
      phases: [],
    }));
    renderPage();

    await waitFor(() => expect(screen.getByText('Apache Kafka Mastery')).toBeInTheDocument());
    await user.click(screen.getByRole('tab', { name: /schedule/i }));

    await waitFor(() =>
      expect(screen.getByText(/Set how many hours a week you plan to study/i)).toBeInTheDocument()
    );
    // Offers the fix rather than leaving the user to guess what is missing.
    expect(screen.getByRole('button', { name: /set schedule/i })).toBeInTheDocument();
  });

  it('shows a roadmap not started here read-only, with no schedule to read', async () => {
    const user = userEvent.setup();
    mockGetRoadmap.mockResolvedValue(makeDetail({ status_here: 'available', enrolment_id: null, associated_subject_ids: [1] }));
    renderPage();
    await waitFor(() => expect(screen.getAllByText('Topic 2').length).toBeGreaterThan(0));

    // Progress belongs to an enrolment: with none here, nothing can be recorded.
    expect(screen.getByRole('combobox', { name: 'Status for Topic 2' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('button', { name: 'Notes for Topic 2' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /set budget|change budget/i })).not.toBeInTheDocument();
    expect(mockGetRoadmapSchedule).not.toHaveBeenCalled();

    await user.click(screen.getByRole('tab', { name: /schedule/i }));
    expect(screen.getByText(/A schedule belongs to a preparation/)).toBeInTheDocument();
    expect(mockUpdateRoadmapTopic).not.toHaveBeenCalled();
  });

  it('places the today marker when today falls inside the charted range', async () => {
    // Regression: `new Date('2026-08-13')` parses a date-only string as UTC
    // midnight while `new Date()` is local, so in any timezone ahead of UTC
    // local-midnight-today sorted *before* a bar starting today. The marker
    // silently disappeared and every bar could sit a day off.
    const user = userEvent.setup();
    const toIso = (offsetDays: number) => {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() + offsetDays);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };

    mockGetRoadmapSchedule.mockResolvedValue(makeSchedule({
      items: [{
        topic_id: 1, phase_id: 1, phase_name: 'Core Foundations', title: 'Topic 1',
        status: 'not_started', estimated_hours: 3, schedule_status: 'projected',
        start: toIso(0), end: toIso(6),
      }],
      phases: [{
        phase_id: 1, phase_name: 'Core Foundations',
        start: toIso(0), end: toIso(6), schedule_status: 'projected',
      }],
    }));
    renderPage();

    await waitFor(() => expect(screen.getByText('Apache Kafka Mastery')).toBeInTheDocument());
    await user.click(screen.getByRole('tab', { name: /schedule/i }));

    await waitFor(() => expect(screen.getByText('Today')).toBeInTheDocument());
    // The legend label always renders; the marker itself is the 2px rule, so
    // assert on the element rather than the caption.
    const markers = document.querySelectorAll('div[class*="MuiBox"]');
    const todayRule = Array.from(markers).find(
      (el) => (el as HTMLElement).style.width === '2px' || getComputedStyle(el).width === '2px'
    );
    expect(todayRule).toBeTruthy();
  });

  it('reports topics with no hours estimate rather than assuming a duration', async () => {
    const user = userEvent.setup();
    mockGetRoadmapSchedule.mockResolvedValue(makeSchedule({ unschedulable_topic_count: 2 }));
    renderPage();

    await waitFor(() => expect(screen.getByText('Apache Kafka Mastery')).toBeInTheDocument());
    await user.click(screen.getByRole('tab', { name: /schedule/i }));

    await waitFor(() =>
      expect(screen.getByText(/2 topic\(s\) have no hours estimate/i)).toBeInTheDocument()
    );
  });

  it('shows an em-dash for an hours percentage the backend declined to compute', async () => {
    mockGetRoadmap.mockResolvedValue(makeDetail({
      progress: {
        ...makeDetail().progress,
        hours_percentage: null, total_estimated_hours: null, completed_estimated_hours: null,
      },
    }));
    renderPage();

    await waitFor(() => expect(screen.getByText('Apache Kafka Mastery')).toBeInTheDocument());
    expect(screen.getByText(/Some topics have no hours estimate/i)).toBeInTheDocument();
  });

  it('saves evidence notes against a topic', async () => {
    const user = userEvent.setup();
    mockUpdateRoadmapTopic.mockResolvedValue(makeTopic(2, { evidence_notes: 'Built a cluster' }));
    renderPage();

    await waitFor(() => expect(screen.getAllByText('Topic 2').length).toBeGreaterThan(0));
    await user.click(screen.getByRole('button', { name: /notes for topic 2/i }));

    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/what did you build/i), 'Built a cluster');
    await user.click(within(dialog).getByRole('button', { name: /save/i }));

    await waitFor(() => {
      expect(mockUpdateRoadmapTopic).toHaveBeenCalledWith(1, 7001, 2, { evidence_notes: 'Built a cluster' }, null);
    });
  });

  it('saves schedule settings', async () => {
    const user = userEvent.setup();
    mockUpdateRoadmap.mockResolvedValue(makeDetail());
    renderPage();

    await waitFor(() => expect(screen.getByText('Apache Kafka Mastery')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /budget/i }));

    const dialog = await screen.findByRole('dialog');
    const hours = within(dialog).getByLabelText(/study hours per week/i);
    await user.clear(hours);
    await user.type(hours, '12');
    await user.click(within(dialog).getByRole('button', { name: /save/i }));

    await waitFor(() => {
      expect(mockUpdateRoadmap).toHaveBeenCalledWith(1, 7001, expect.objectContaining({ weekly_hours_budget: 12 }), null);
    });
  });

  it('shows a retry-able error state on fetch failure', async () => {
    const user = userEvent.setup();
    mockGetRoadmap.mockRejectedValue(new Error('network error'));
    renderPage();

    await waitFor(() => expect(screen.getByText(/Could not load this roadmap\..*Nothing was changed\./i)).toBeInTheDocument());

    mockGetRoadmap.mockResolvedValue(makeDetail());
    await user.click(screen.getByRole('button', { name: /retry/i }));
    await waitFor(() => expect(screen.getByText('Apache Kafka Mastery')).toBeInTheDocument());
  });
});

describe('RoadmapDetailPage sheet tabs', () => {
  it('keeps the original tabs for a single-sheet roadmap', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText('Apache Kafka Mastery')).toBeInTheDocument());
    expect(tabNames()).toEqual(['Syllabus', 'Phase overview', 'Schedule']);
  });

  it('keeps the single Reference tables tab and button for a single-sheet roadmap', async () => {
    mockGetRoadmap.mockResolvedValue(makeDetail({ resources: [makeResource(11, 'Commands')] }));
    renderPage();
    await waitFor(() => expect(screen.getByText('Apache Kafka Mastery')).toBeInTheDocument());
    expect(tabNames()).toEqual(['Syllabus', 'Phase overview', 'Schedule', 'Reference tables (1)']);
    expect(screen.getByRole('button', { name: 'Reference tables (1)' })).toBeInTheDocument();
  });

  it('shows one tab per sheet in workbook order, then Schedule', async () => {
    mockGetRoadmap.mockResolvedValue(makeMultiSheet());
    renderPage();
    await waitFor(() => expect(screen.getByText('Apache Kafka Mastery')).toBeInTheDocument());

    expect(tabNames()).toEqual(['Master Syllabus', 'Progress Tracker', 'Commands', 'Glossary', 'Schedule']);
    expect(screen.getByRole('tab', { name: 'Master Syllabus' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('button', { name: /reference tables/i })).not.toBeInTheDocument();
  });

  it('gives a resource missing from the layout a tab after the layout’s own, in (order_index, id) order', async () => {
    const detail = makeMultiSheet();
    detail.resources = [
      ...detail.resources,
      { ...makeResource(21, 'Later orphan'), order_index: 9 },
      { ...makeResource(23, 'Tie, higher id'), order_index: 5 },
      { ...makeResource(22, 'Tie, lower id'), order_index: 5 },
    ];
    mockGetRoadmap.mockResolvedValue(detail);
    renderPage();
    await waitFor(() => expect(screen.getByText('Apache Kafka Mastery')).toBeInTheDocument());

    expect(tabNames()).toEqual([
      'Master Syllabus', 'Progress Tracker', 'Commands', 'Glossary',
      'Tie, lower id', 'Tie, higher id', 'Later orphan', 'Schedule',
    ]);
  });

  it('has no separate Phase overview tab when a tracker exists; the header button selects the tracker', async () => {
    const user = userEvent.setup();
    mockGetRoadmap.mockResolvedValue(makeMultiSheet());
    renderPage();
    await waitFor(() => expect(screen.getByText('Apache Kafka Mastery')).toBeInTheDocument());

    expect(screen.queryByRole('tab', { name: 'Phase overview' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Phase overview' }));
    expect(screen.getByRole('tab', { name: 'Progress Tracker' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Phase by phase')).toBeInTheDocument();
  });

  it('adds a Phase overview tab before Schedule when there is no tracker sheet', async () => {
    const user = userEvent.setup();
    mockGetRoadmap.mockResolvedValue(makeMultiSheet([
      { name: 'Master Syllabus', kind: 'syllabus' },
      { name: 'Commands', kind: 'resource', resource_id: 11 },
    ]));
    renderPage();
    await waitFor(() => expect(screen.getByText('Apache Kafka Mastery')).toBeInTheDocument());

    expect(tabNames()).toEqual(['Master Syllabus', 'Commands', 'Glossary', 'Phase overview', 'Schedule']);
    await user.click(screen.getByRole('button', { name: 'Phase overview' }));
    expect(screen.getByRole('tab', { name: 'Phase overview' })).toHaveAttribute('aria-selected', 'true');
  });

  it('shows only its own table on a resource tab', async () => {
    const user = userEvent.setup();
    mockGetRoadmap.mockResolvedValue(makeMultiSheet());
    renderPage();
    await waitFor(() => expect(screen.getByText('Apache Kafka Mastery')).toBeInTheDocument());

    await user.click(screen.getByRole('tab', { name: 'Glossary' }));
    expect(screen.getByRole('heading', { name: 'Glossary' })).toBeInTheDocument();
    expect(screen.getByText('Glossary cell')).toBeInTheDocument();
    expect(screen.queryByText('Commands cell')).not.toBeInTheDocument();
    // The syllabus table is not shown; Topic 1 appears only in the learning-path panel.
    expect(screen.getAllByText('Topic 1')).toHaveLength(1);
  });

  it('opens the syllabus on a phase picked in the journey view', async () => {
    const user = userEvent.setup();
    mockGetRoadmap.mockResolvedValue(makeMultiSheet());
    renderPage();
    await waitFor(() => expect(screen.getByText('Apache Kafka Mastery')).toBeInTheDocument());

    await user.click(screen.getByRole('tab', { name: 'Progress Tracker' }));
    await user.click(screen.getByRole('button', { name: 'View topics in Phase B' }));

    expect(screen.getByRole('tab', { name: 'Master Syllabus' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Topic 3')).toBeInTheDocument();
    expect(screen.getAllByText('Topic 1')).toHaveLength(1);
  });

  it('gives several syllabus sheets one tab and names the others', async () => {
    mockGetRoadmap.mockResolvedValue(makeMultiSheet([
      { name: 'Core', kind: 'syllabus' },
      { name: 'Advanced', kind: 'syllabus' },
      { name: 'Extras', kind: 'syllabus' },
      { name: 'Commands', kind: 'resource', resource_id: 11 },
    ]));
    renderPage();
    await waitFor(() => expect(screen.getByText('Apache Kafka Mastery')).toBeInTheDocument());

    expect(tabNames()).toEqual(['Core', 'Commands', 'Glossary', 'Phase overview', 'Schedule']);
    expect(screen.getByText('Also includes topics from: Advanced, Extras')).toBeInTheDocument();
  });
});

describe('RoadmapDetailPage sheet purpose and deep links', () => {
  beforeEach(() => {
    mockUpdateRoadmapResource.mockImplementation(async (_r: number, resourceId: number, purpose: string) => ({
      ...makeResource(resourceId, 'x'), purpose,
    }));
  });

  const stateOf = (name: RegExp | string) => screen.getByRole('switch', { name });

  it('shows a Show in Study Library switch on a resource tab: on for reference, off for plan', async () => {
    const user = userEvent.setup();
    mockGetRoadmap.mockResolvedValue({
      ...makeMultiSheet(),
      resources: [makeResource(11, 'Commands'), makeResource(12, 'Glossary', 'plan')],
    });
    renderPage();
    await waitFor(() => expect(screen.getByText('Apache Kafka Mastery')).toBeInTheDocument());

    await user.click(screen.getByRole('tab', { name: 'Commands' }));
    expect(stateOf('Show in Study Library')).toBeChecked();
    await user.click(screen.getByRole('tab', { name: 'Glossary' }));
    expect(stateOf('Show in Study Library')).not.toBeChecked();
  });

  it('calls the PATCH when the switch is turned off, and shows the new state', async () => {
    const user = userEvent.setup();
    mockGetRoadmap.mockResolvedValue(makeMultiSheet());
    renderPage();
    await waitFor(() => expect(screen.getByText('Apache Kafka Mastery')).toBeInTheDocument());

    await user.click(screen.getByRole('tab', { name: 'Glossary' }));
    await user.click(stateOf('Show in Study Library'));

    await waitFor(() => expect(mockUpdateRoadmapResource).toHaveBeenCalledWith(1, 12, 'plan', null));
    await waitFor(() => expect(stateOf('Show in Study Library')).not.toBeChecked());

    await user.click(stateOf('Show in Study Library'));
    await waitFor(() => expect(mockUpdateRoadmapResource).toHaveBeenLastCalledWith(1, 12, 'reference', null));
    await waitFor(() => expect(stateOf('Show in Study Library')).toBeChecked());
  });

  it('keeps the switch where it was and says so when the PATCH fails', async () => {
    const user = userEvent.setup();
    mockUpdateRoadmapResource.mockRejectedValue(new Error('boom'));
    mockGetRoadmap.mockResolvedValue(makeMultiSheet());
    renderPage();
    await waitFor(() => expect(screen.getByText('Apache Kafka Mastery')).toBeInTheDocument());

    await user.click(screen.getByRole('tab', { name: 'Glossary' }));
    await user.click(stateOf('Show in Study Library'));

    expect(await screen.findByText(/Failed to change where this sheet is shown/)).toBeInTheDocument();
    expect(stateOf('Show in Study Library')).toBeChecked();
  });

  it('puts a switch on each table of a single-sheet roadmap’s Reference tables tab', async () => {
    const user = userEvent.setup();
    mockGetRoadmap.mockResolvedValue(makeDetail({
      resources: [makeResource(11, 'Commands'), makeResource(12, 'Glossary')],
    }));
    renderPage();
    await waitFor(() => expect(screen.getByText('Apache Kafka Mastery')).toBeInTheDocument());

    await user.click(screen.getByRole('tab', { name: 'Reference tables (2)' }));
    const switches = screen.getAllByRole('switch', { name: 'Show in Study Library' });
    expect(switches).toHaveLength(2);

    await user.click(switches[1]);
    await waitFor(() => expect(mockUpdateRoadmapResource).toHaveBeenCalledWith(1, 12, 'plan', null));
  });

  it('opens a multi-sheet roadmap on the linked resource’s tab', async () => {
    mockGetRoadmap.mockResolvedValue(makeMultiSheet());
    renderPage('/roadmaps/1?resource=12');
    await waitFor(() => expect(screen.getByText('Apache Kafka Mastery')).toBeInTheDocument());

    expect(screen.getByRole('tab', { name: 'Glossary' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('heading', { name: 'Glossary' })).toBeInTheDocument();
  });

  it('opens the tab of a resource the stored layout does not mention', async () => {
    const detail = makeMultiSheet();
    detail.resources = [...detail.resources, makeResource(13, 'Orphan sheet')];
    mockGetRoadmap.mockResolvedValue(detail);
    renderPage('/roadmaps/1?resource=13');
    await waitFor(() => expect(screen.getByText('Apache Kafka Mastery')).toBeInTheDocument());

    expect(screen.getByRole('tab', { name: 'Orphan sheet' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('heading', { name: 'Orphan sheet' })).toBeInTheDocument();
  });

  it('lets the learner leave the linked tab', async () => {
    const user = userEvent.setup();
    mockGetRoadmap.mockResolvedValue(makeMultiSheet());
    renderPage('/roadmaps/1?resource=12');
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Glossary' })).toHaveAttribute('aria-selected', 'true'));

    await user.click(screen.getByRole('tab', { name: 'Commands' }));
    expect(screen.getByRole('tab', { name: 'Commands' })).toHaveAttribute('aria-selected', 'true');
  });

  it.each(['999', 'abc', '0', ''])('falls back to the default tab, silently, for ?resource=%s', async (value) => {
    mockGetRoadmap.mockResolvedValue(makeMultiSheet());
    renderPage(`/roadmaps/1?resource=${value}`);
    await waitFor(() => expect(screen.getByText('Apache Kafka Mastery')).toBeInTheDocument());

    expect(screen.getByRole('tab', { name: 'Master Syllabus' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('opens Reference tables and scrolls to the linked table on a single-sheet roadmap', async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    mockGetRoadmap.mockResolvedValue(makeDetail({
      resources: [makeResource(11, 'Commands'), makeResource(12, 'Glossary')],
    }));
    renderPage('/roadmaps/1?resource=12');
    await waitFor(() => expect(screen.getByText('Apache Kafka Mastery')).toBeInTheDocument());

    expect(screen.getByRole('tab', { name: 'Reference tables (2)' })).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1));
    expect((scrollIntoView.mock.contexts[0] as HTMLElement).id).toBe('resource-12');
  });

  it('does not scroll again when the roadmap refreshes after a switch change', async () => {
    const user = userEvent.setup();
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    mockGetRoadmap.mockResolvedValue(makeDetail({
      resources: [makeResource(11, 'Commands'), makeResource(12, 'Glossary')],
    }));
    renderPage('/roadmaps/1?resource=12');
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1));

    await user.click(screen.getAllByRole('switch', { name: 'Show in Study Library' })[0]);
    await waitFor(() => expect(mockUpdateRoadmapResource).toHaveBeenCalled());
    await waitFor(() => expect(screen.getAllByRole('switch', { name: 'Show in Study Library' })[0]).not.toBeChecked());
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });
});
