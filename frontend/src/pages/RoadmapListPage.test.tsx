// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { RoadmapListPage } from './RoadmapListPage';
import { RoadmapProgress, RoadmapSummary } from '../types/roadmap';
import { startedIn, stoppedIn, unassociated } from '../test/fixtures/roadmapContext';

const mockGetRoadmaps = vi.fn();
const mockCreateRoadmap = vi.fn();
const mockDeleteRoadmap = vi.fn();
const mockStartRoadmap = vi.fn();
const mockStopRoadmap = vi.fn();
const mockAssociate = vi.fn();
const mockUnassociate = vi.fn();
const mockPreparation = vi.fn();
const mockRefresh = vi.fn();
const mockDeletePreview = vi.fn();
const mockRetire = vi.fn();
const mockRestoreRetired = vi.fn();

import { withActive } from '../test/activeContext';
vi.mock('../services/api', () => ({
  getScopedRoadmaps: (...args: any[]) => mockGetRoadmaps(...args),
  createRoadmap: (...args: any[]) => mockCreateRoadmap(...args),
  deleteRoadmap: (...args: any[]) => mockDeleteRoadmap(...args),
  startRoadmap: (...args: any[]) => mockStartRoadmap(...args),
  stopRoadmap: (...args: any[]) => mockStopRoadmap(...args),
  associateRoadmap: (...args: any[]) => mockAssociate(...args),
  unassociateRoadmap: (...args: any[]) => mockUnassociate(...args),
  getRoadmapDeletePreview: (...args: any[]) => mockDeletePreview(...args),
  retireRoadmap: (...args: any[]) => mockRetire(...args),
  restoreRoadmap: (...args: any[]) => mockRestoreRetired(...args),
}));

vi.mock('../context/PreparationContext', () => ({
  usePreparation: () => withActive(mockPreparation()),
}));

vi.mock('../components/roadmap/RoadmapImportModal', () => ({
  RoadmapImportModal: ({ open, onImported, subjectId }: any) =>
    open ? (
      <div>
        <div>Import Modal Open</div>
        <div>Import scope: {subjectId === null ? 'no preparation' : subjectId}</div>
        <button onClick={() => onImported(77)}>Simulate Imported</button>
      </div>
    ) : null,
}));

function makeProgress(overrides: Partial<RoadmapProgress> = {}): RoadmapProgress {
  return {
    total_topics: 10,
    not_started_count: 6,
    in_progress_count: 1,
    completed_count: 3,
    skipped_count: 0,
    completion_percentage: 30,
    hours_percentage: 25,
    total_estimated_hours: 40,
    completed_estimated_hours: 10,
    ...overrides,
  };
}

function makeRoadmap(overrides: Partial<RoadmapSummary> = {}): RoadmapSummary {
  return {
    id: 1,
    title: 'Apache Kafka Mastery',
    description: null,
    source_filename: 'kafka.xlsx',
    start_date: null,
    weekly_hours_budget: null,
    ...unassociated('unassociated'),
    created_at: '2026-01-01T00:00:00',
    updated_at: '2026-01-01T00:00:00',
    progress: makeProgress(),
    ...overrides,
  };
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/roadmaps']}>
      <Routes>
        <Route path="/roadmaps" element={<RoadmapListPage />} />
        <Route path="/roadmaps/:roadmapId" element={<div>Roadmap Detail Page</div>} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockRefresh.mockResolvedValue(undefined);
  mockPreparation.mockReturnValue({ selected: null, refresh: mockRefresh });
});

const DATABRICKS = { id: 2, name: 'Databricks', kind: 'skill' };
const PSM = { id: 1, name: 'PSM I', kind: 'certification' };

describe('RoadmapListPage', () => {
  it('shows an empty state listing the supported formats', async () => {
    mockGetRoadmaps.mockResolvedValue([]);
    renderPage();
    await waitFor(() => expect(screen.getByText(/No roadmaps yet/i)).toBeInTheDocument());
  });

  it('lists roadmaps with their real progress', async () => {
    mockGetRoadmaps.mockResolvedValue([makeRoadmap()]);
    renderPage();

    await waitFor(() => expect(screen.getByText('Apache Kafka Mastery')).toBeInTheDocument());
    expect(screen.getByText(/3 of 10 complete/)).toHaveTextContent(/· 30% · 10h of 40h/);
    expect(screen.getByRole('progressbar', { name: /30% of the topics marked done/ })).toBeInTheDocument();
  });

  it('renders an em-dash and no progress bar when a roadmap has nothing to measure', async () => {
    // A roadmap with no topics is not "0% complete" -- showing 0 would assert
    // progress the backend explicitly declined to claim by returning null.
    mockGetRoadmaps.mockResolvedValue([
      makeRoadmap({
        progress: makeProgress({
          total_topics: 0, not_started_count: 0, in_progress_count: 0, completed_count: 0,
          completion_percentage: null, hours_percentage: null,
          total_estimated_hours: null, completed_estimated_hours: null,
        }),
      }),
    ]);
    renderPage();

    await waitFor(() => expect(screen.getByText('Apache Kafka Mastery')).toBeInTheDocument());
    expect(screen.getByText('No topics yet')).toBeInTheDocument();
    expect(screen.queryByText(/0%/)).not.toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('navigates to the detail page when a roadmap card is clicked', async () => {
    const user = userEvent.setup();
    mockGetRoadmaps.mockResolvedValue([makeRoadmap()]);
    renderPage();

    await waitFor(() => expect(screen.getByText('Apache Kafka Mastery')).toBeInTheDocument());
    await user.click(screen.getByText('Apache Kafka Mastery'));
    await waitFor(() => expect(screen.getByText('Roadmap Detail Page')).toBeInTheDocument());
  });

  it('navigates straight to a freshly imported roadmap', async () => {
    const user = userEvent.setup();
    mockGetRoadmaps.mockResolvedValue([]);
    renderPage();

    await waitFor(() => expect(screen.getByText(/No roadmaps yet/i)).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /import roadmap/i }));
    await waitFor(() => expect(screen.getByText('Import Modal Open')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: /simulate imported/i }));
    await waitFor(() => expect(screen.getByText('Roadmap Detail Page')).toBeInTheDocument());
  });

  it('creates a roadmap and opens it', async () => {
    const user = userEvent.setup();
    mockGetRoadmaps.mockResolvedValue([]);
    mockCreateRoadmap.mockResolvedValue({ id: 5, title: 'Rust' });
    renderPage();

    await waitFor(() => expect(screen.getByRole('button', { name: /new roadmap/i })).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /new roadmap/i }));
    await user.type(screen.getByLabelText(/title/i), 'Rust');
    await user.click(screen.getByRole('button', { name: /^create$/i }));

    await waitFor(() => expect(mockCreateRoadmap).toHaveBeenCalledWith({ title: 'Rust' }));
    await waitFor(() => expect(screen.getByText('Roadmap Detail Page')).toBeInTheDocument());
  });

  it('requires confirmation before deleting, then refetches', async () => {
    const user = userEvent.setup();
    mockGetRoadmaps.mockResolvedValue([makeRoadmap()]);
    mockDeleteRoadmap.mockResolvedValue(undefined);
    mockDeletePreview.mockResolvedValue({ kind: 'roadmap', id: 1, name: 'Apache Kafka Mastery', has_work: false, contexts: [] });
    renderPage();

    await waitFor(() => expect(screen.getByText('Apache Kafka Mastery')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /delete apache kafka mastery/i }));

    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText(/cannot be undone/i)).toBeInTheDocument();
    expect(mockDeletePreview).toHaveBeenCalledWith(1);
    expect(mockDeleteRoadmap).not.toHaveBeenCalled();
    // Nothing recorded anywhere: no Retire offer, no name to type.
    expect(within(dialog).queryByRole('button', { name: /^retire$/i })).not.toBeInTheDocument();

    mockGetRoadmaps.mockResolvedValue([]);
    await user.click(within(dialog).getByRole('button', { name: /^delete$/i }));

    await waitFor(() => expect(mockDeleteRoadmap).toHaveBeenCalledWith(1, null, undefined));
    await waitFor(() => expect(screen.getByText(/No roadmaps yet/i)).toBeInTheDocument());
  });

  it('with work anywhere, lists each preparation’s losses, offers Retire and deletes only with the name typed', async () => {
    const user = userEvent.setup();
    mockGetRoadmaps.mockResolvedValue([makeRoadmap()]);
    mockDeleteRoadmap.mockResolvedValue(undefined);
    mockRetire.mockResolvedValue({});
    const losses = (context_name: string, extra: object) => ({
      context_name, subject_id: 1, learning_domain_id: null, topics_in_progress: 0, topics_completed: 0,
      demonstrations: 0, section_reads: 0, private_sections: 0, plan_sheets: 0, ...extra,
    });
    mockDeletePreview.mockResolvedValue({
      kind: 'roadmap', id: 1, name: 'Apache Kafka Mastery', has_work: true,
      contexts: [losses('Kafka', { topics_completed: 2, demonstrations: 2 }), losses('Azure', { plan_sheets: 1 })],
    });
    renderPage();

    await waitFor(() => expect(screen.getByText('Apache Kafka Mastery')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /delete apache kafka mastery/i }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText(/2 topics completed, 2 demonstrations/)).toBeInTheDocument();
    expect(within(dialog).getByText(/1 plan sheet/)).toBeInTheDocument();

    const del = within(dialog).getByRole('button', { name: /^delete$/i });
    expect(del).toBeDisabled();
    await user.type(within(dialog).getByLabelText(/type “apache kafka mastery”/i), 'Apache Kafka');
    expect(del).toBeDisabled();
    await user.type(within(dialog).getByLabelText(/type “apache kafka mastery”/i), ' Mastery');
    expect(del).toBeEnabled();

    await user.click(within(dialog).getByRole('button', { name: /^retire$/i }));
    await waitFor(() => expect(mockRetire).toHaveBeenCalledWith(1, null));
    expect(mockDeleteRoadmap).not.toHaveBeenCalled();
  });

  it('shows a retry-able error state on fetch failure', async () => {
    const user = userEvent.setup();
    mockGetRoadmaps.mockRejectedValue(new Error('network error'));
    renderPage();

    await waitFor(() => expect(screen.getByText(/Could not load your roadmaps\..*Nothing was changed\./i)).toBeInTheDocument());
    mockGetRoadmaps.mockResolvedValue([]);
    await user.click(screen.getByRole('button', { name: /retry/i }));
    await waitFor(() => expect(screen.getByText(/No roadmaps yet/i)).toBeInTheDocument());
  });

  it('with no preparation chosen, asks only for roadmaps that belong to none', async () => {
    mockGetRoadmaps.mockResolvedValue([makeRoadmap(unassociated('unassociated'))]);
    renderPage();
    await waitFor(() => expect(screen.getByText('Apache Kafka Mastery')).toBeInTheDocument());
    expect(mockGetRoadmaps).toHaveBeenCalledWith(null);
    expect(screen.queryByRole('button', { name: /unlink/i })).not.toBeInTheDocument();
  });

  it('asks for the chosen preparation\'s roadmaps, and unlinks one only after confirming', async () => {
    const user = userEvent.setup();
    mockPreparation.mockReturnValue({ selected: DATABRICKS, refresh: mockRefresh });
    mockGetRoadmaps.mockResolvedValue([makeRoadmap({ id: 3, title: 'Storage FileSystems', ...startedIn(2) })]);
    mockUnassociate.mockResolvedValue(undefined);
    renderPage();

    await waitFor(() => expect(screen.getByText('Storage FileSystems')).toBeInTheDocument());
    expect(mockGetRoadmaps).toHaveBeenCalledWith(2);
    await user.click(screen.getByRole('button', { name: /unlink storage filesystems/i }));
    const dialog = await screen.findByRole('dialog');
    // Its progress in Databricks is kept: unlinking stops it there, never deletes.
    expect(within(dialog).getByText(/will no longer be Databricks/i)).toHaveTextContent(/progress in Databricks is kept/);
    expect(mockUnassociate).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: /^unlink$/i }));
    await waitFor(() => expect(mockUnassociate).toHaveBeenCalledWith(3, 2));
    // The preparation's roadmap capability is re-read from the server, never assumed.
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
  });

  it('cancelling the unlink changes nothing', async () => {
    const user = userEvent.setup();
    mockPreparation.mockReturnValue({ selected: DATABRICKS, refresh: mockRefresh });
    mockGetRoadmaps.mockResolvedValue([makeRoadmap({ id: 3, title: 'Storage FileSystems', ...startedIn(2) })]);
    renderPage();

    await waitFor(() => expect(screen.getByText('Storage FileSystems')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /unlink storage filesystems/i }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /cancel/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(mockUnassociate).not.toHaveBeenCalled();
  });

  it('shows the latest preparation\'s roadmaps when an earlier answer arrives late', async () => {
    let releaseFirst: (v: RoadmapSummary[]) => void = () => {};
    mockGetRoadmaps
      .mockImplementationOnce(() => new Promise((r) => { releaseFirst = r; }))
      .mockResolvedValueOnce([makeRoadmap({ id: 9, title: 'PSM plan', ...startedIn(1) })]);
    mockPreparation.mockReturnValue({ selected: DATABRICKS, refresh: mockRefresh });
    const view = renderPage();
    mockPreparation.mockReturnValue({ selected: PSM, refresh: mockRefresh });
    view.rerender(
      <MemoryRouter initialEntries={['/roadmaps']}>
        <Routes>
          <Route path="/roadmaps" element={<RoadmapListPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByText('PSM plan')).toBeInTheDocument());
    releaseFirst([makeRoadmap({ id: 3, title: 'Storage FileSystems', ...startedIn(2) })]);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText('Storage FileSystems')).not.toBeInTheDocument();
    expect(screen.getByText('PSM plan')).toBeInTheDocument();
  });

  it('archiving stops the roadmap in this preparation only, through its enrolment', async () => {
    const user = userEvent.setup();
    mockPreparation.mockReturnValue({ selected: DATABRICKS, refresh: mockRefresh });
    mockGetRoadmaps.mockResolvedValue([makeRoadmap({ id: 3, title: 'Storage FileSystems', ...startedIn(2, 41) })]);
    mockStopRoadmap.mockResolvedValue({});
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Archive Storage FileSystems' }));
    await waitFor(() => expect(mockStopRoadmap).toHaveBeenCalledWith(3, 41, 2));
    expect(mockUnassociate).not.toHaveBeenCalled();
    expect(mockDeleteRoadmap).not.toHaveBeenCalled();
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
  });

  it('offers no archive for a roadmap not started here', async () => {
    mockPreparation.mockReturnValue({ selected: DATABRICKS, refresh: mockRefresh });
    mockGetRoadmaps.mockResolvedValue([
      makeRoadmap({ id: 3, title: 'Storage FileSystems', ...unassociated('available'), associated_subject_ids: [2] }),
    ]);
    renderPage();
    await screen.findByText('Storage FileSystems');
    expect(screen.queryByRole('button', { name: 'Archive Storage FileSystems' })).not.toBeInTheDocument();
  });

  it('lists a roadmap its Domain gives it as its own, before and after Start here, with nothing to link or unlink', async () => {
    // Given through the Domain, the Track is never in associated_subject_ids: `inherited`
    // before Start here, `active` after (Domains spec §6.3).
    mockPreparation.mockReturnValue({ selected: DATABRICKS, refresh: mockRefresh });
    mockGetRoadmaps.mockResolvedValue([
      makeRoadmap({ id: 4, title: 'Azure roadmap', associated_subject_ids: [], status_here: 'inherited', enrolment_id: null }),
      makeRoadmap({ id: 5, title: 'Lakehouse roadmap', associated_subject_ids: [], status_here: 'active', enrolment_id: 50 }),
    ]);
    renderPage();

    expect(await screen.findByText('Azure roadmap')).toBeInTheDocument();
    expect(screen.getByText('Lakehouse roadmap')).toBeInTheDocument();
    for (const title of ['Azure roadmap', 'Lakehouse roadmap']) {
      // Unlinking is the Domain's to do (the Track's request would be a 404); linking would be redundant.
      expect(screen.queryByRole('button', { name: `Unlink ${title} from Databricks` })).toBeNull();
      expect(screen.queryByRole('button', { name: `Link ${title} to Databricks` })).toBeNull();
    }
    // Started here, it is stopped by archiving, as any roadmap started here is.
    expect(screen.getByRole('button', { name: 'Archive Lakehouse roadmap' })).toBeInTheDocument();
  });

  it('linking a loose roadmap associates it and starts it here, after confirming', async () => {
    const user = userEvent.setup();
    mockPreparation.mockReturnValue({ selected: DATABRICKS, refresh: mockRefresh });
    mockGetRoadmaps.mockResolvedValue([makeRoadmap({ id: 1, title: 'Apache Kafka Mastery', ...unassociated('unassociated') })]);
    mockAssociate.mockResolvedValue({});
    mockStartRoadmap.mockResolvedValue({});
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Link Apache Kafka Mastery to Databricks' }));
    const dialog = await screen.findByRole('dialog');
    expect(mockAssociate).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: /^link$/i }));
    await waitFor(() => expect(mockStartRoadmap).toHaveBeenCalledWith(1, 2));
    expect(mockAssociate).toHaveBeenCalledWith(1, 2);
    expect(mockAssociate.mock.invocationCallOrder[0]).toBeLessThan(mockStartRoadmap.mock.invocationCallOrder[0]);
  });

  it('imports into the chosen preparation, or into none', async () => {
    const user = userEvent.setup();
    mockGetRoadmaps.mockResolvedValue([]);
    mockPreparation.mockReturnValue({ selected: DATABRICKS, refresh: mockRefresh });
    const view = renderPage();
    await user.click(await screen.findByRole('button', { name: /import roadmap/i }));
    expect(screen.getByText('Import scope: 2')).toBeInTheDocument();
    view.unmount();

    mockPreparation.mockReturnValue({ selected: null, refresh: mockRefresh });
    renderPage();
    await user.click(await screen.findByRole('button', { name: /import roadmap/i }));
    expect(screen.getByText('Import scope: no preparation')).toBeInTheDocument();
  });
});

describe('RoadmapListPage: archived roadmaps can be restored', () => {
  const archivedFor = (subjectId: number) => makeRoadmap({ id: 4, title: 'Old plan', ...stoppedIn(subjectId) });

  it('reads archived roadmaps only when asked, in the same scope, and restores one', async () => {
    const user = userEvent.setup();
    mockPreparation.mockReturnValue({ selected: DATABRICKS, refresh: mockRefresh });
    mockGetRoadmaps.mockImplementation((_sid: number | null, includeArchived?: boolean) => Promise.resolve(
      includeArchived ? [makeRoadmap({ id: 3, title: 'Live plan', ...startedIn(2) }), archivedFor(2)] : [makeRoadmap({ id: 3, title: 'Live plan', ...startedIn(2) })],
    ));
    mockStartRoadmap.mockResolvedValue({});
    renderPage();

    await waitFor(() => expect(screen.getByText('Live plan')).toBeInTheDocument());
    // Not read until asked for: the page's own request is unchanged.
    expect(mockGetRoadmaps).toHaveBeenCalledTimes(1);
    expect(mockGetRoadmaps).toHaveBeenCalledWith(2);

    await user.click(screen.getByRole('button', { name: 'Show archived roadmaps' }));
    const section = screen.getByRole('region', { name: 'Archived roadmaps' });
    expect(await within(section).findByText('Old plan')).toBeInTheDocument();
    expect(within(section).queryByText('Live plan')).not.toBeInTheDocument();
    expect(mockGetRoadmaps).toHaveBeenCalledWith(2, true, true);

    await user.click(within(section).getByRole('button', { name: 'Restore Old plan' }));
    // Start here restores the stopped enrolment, with its progress; still linked, so no association call.
    await waitFor(() => expect(mockStartRoadmap).toHaveBeenCalledWith(4, 2));
    expect(mockAssociate).not.toHaveBeenCalled();
    // The preparation's roadmap claim follows the restore.
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
  });

  it('says when there is nothing archived', async () => {
    const user = userEvent.setup();
    mockGetRoadmaps.mockResolvedValue([]);
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Show archived roadmaps' }));
    expect(await screen.findByText('No archived roadmaps belong to no preparation.')).toBeInTheDocument();
    expect(mockGetRoadmaps).toHaveBeenCalledWith(null, true, true);
  });

  it('says a restore that failed changed nothing', async () => {
    const user = userEvent.setup();
    mockPreparation.mockReturnValue({ selected: DATABRICKS, refresh: mockRefresh });
    mockGetRoadmaps.mockImplementation((_sid: number | null, includeArchived?: boolean) => Promise.resolve(includeArchived ? [archivedFor(2)] : []));
    mockStartRoadmap.mockRejectedValue(new Error('offline'));
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Show archived roadmaps' }));
    await user.click(await screen.findByRole('button', { name: 'Restore Old plan' }));
    expect(await screen.findByText(/Failed to restore Old plan\. Nothing was changed\./)).toBeInTheDocument();
  });
});
