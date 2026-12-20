// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { DomainsPage } from './DomainsPage';
import { deletePreviewLines } from '../services/domainDelete';

const api = {
  getLearningDomains: vi.fn(), getSubjects: vi.fn(), getContentPacks: vi.fn(), createLearningDomain: vi.fn(),
  updateLearningDomain: vi.fn(), getLearningDomainDeletePreview: vi.fn(), deleteLearningDomain: vi.fn(),
  setSubjectLearningDomain: vi.fn(), getDomainContentPacks: vi.fn(), attachDomainContentPack: vi.fn(),
  upgradeDomainContentPack: vi.fn(), detachDomainContentPack: vi.fn(), getPackFollowers: vi.fn(),
};
vi.mock('../services/api', () => Object.fromEntries(
  ['getLearningDomains', 'getSubjects', 'getContentPacks', 'createLearningDomain', 'updateLearningDomain',
    'getLearningDomainDeletePreview', 'deleteLearningDomain', 'setSubjectLearningDomain', 'getDomainContentPacks',
    'attachDomainContentPack', 'upgradeDomainContentPack', 'detachDomainContentPack', 'getPackFollowers']
    .map((k) => [k, (...a: unknown[]) => (api as Record<string, (...x: unknown[]) => unknown>)[k](...a)]),
));

const refresh = vi.fn();
/** What is open in the header's Domain when the learner comes here. */
let mockHeader: Record<string, unknown> = {};
vi.mock('../context/PreparationContext', () => ({ usePreparation: () => ({ refresh, ...mockHeader }) }));

const subject = (id: number, name: string, kind: 'skill' | 'certification', learning_domain_id: number | null = null) => ({
  id, name, slug: name.toLowerCase(), kind, is_archived: false, display_order: id, has_exam_profile: false,
  question_count: 0, learning_domain_id,
  readiness: { state: 'needs_evaluation', mock_count: 0, pass_mark: null, recent_scores: [], is_stale: false, domains: [], weakest_domain: null, blockers: [] },
});

const AZURE = {
  id: 1, name: 'Azure', description: "Microsoft's data platform", display_order: 100, created_at: '2026-12-08T10:00:00',
  deleted_at: null, tracks: [{ id: 6, name: 'ADF', kind: 'skill', is_archived: false }], pack_count: 1, roadmap_count: 0,
};
const OLD = { ...AZURE, id: 2, name: 'Old area', description: null, deleted_at: '2026-12-01T10:00:00', tracks: [], pack_count: 0 };

const ADF_PIN = {
  pack_id: 'adf', pack_version: 2, latest_version: 3, title: 'Azure Data Factory', chapter_count: 23,
  written_scenario_count: 18, source: 'own', origin: 'learner',
};
const KAFKA = { pack_id: 'kafka', title: 'Apache Kafka', chapter_count: 21, written_scenario_count: 18, latest_version: 2 };

const renderPage = () => render(<MemoryRouter><DomainsPage /></MemoryRouter>);

beforeEach(() => {
  Object.values(api).forEach((fn) => fn.mockReset());
  refresh.mockReset().mockResolvedValue(undefined);
  api.getLearningDomains.mockResolvedValue([AZURE, OLD]);
  api.getSubjects.mockResolvedValue([subject(6, 'ADF', 'skill', 1), subject(4, 'CCDAK', 'certification')]);
  api.getContentPacks.mockResolvedValue([{ ...KAFKA }, { pack_id: 'adf', title: 'Azure Data Factory', chapter_count: 23, written_scenario_count: 18 }]);
  api.getDomainContentPacks.mockResolvedValue([ADF_PIN]);
});

describe('DomainsPage (Domains spec §6.1)', () => {
  it('lists live Domains with their preparations and guides, standalone preparations, and tombstones apart', async () => {
    renderPage();
    const azure = await screen.findByRole('region', { name: 'Azure' });
    expect(within(azure).getByRole('heading', { name: 'ADF', level: 4 })).toBeInTheDocument();
    expect(await within(azure).findByText('Pinned at version 2; version 3 is available.')).toBeInTheDocument();
    expect(within(azure).getByRole('button', { name: 'Pin to Azure' })).toBeInTheDocument();

    const standalone = screen.getByRole('region', { name: 'Preparations in no Domain' });
    expect(within(standalone).getByText(/Put it in a Domain to read a guide/)).toBeInTheDocument();

    const deleted = screen.getByRole('region', { name: 'Deleted Domains' });
    expect(within(deleted).getByRole('heading', { name: 'Old area' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Old area' })).not.toBeInTheDocument();
  });

  it('creates a Domain from the form and moves nothing', async () => {
    const user = userEvent.setup();
    api.createLearningDomain.mockResolvedValue({ ...AZURE, id: 3, name: 'Data', tracks: [] });
    renderPage();
    await user.type(await screen.findByLabelText(/^Name/), '  Data ');
    await user.click(screen.getByRole('button', { name: 'Create Domain' }));
    await waitFor(() => expect(api.createLearningDomain).toHaveBeenCalledWith({ name: 'Data', description: null }));
    expect(await screen.findByText(/Data is created. It holds nothing yet/)).toBeInTheDocument();
    expect(api.setSubjectLearningDomain).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalled();
  });

  it("shows the server's reason when a name is taken", async () => {
    const user = userEvent.setup();
    api.createLearningDomain.mockRejectedValue({ response: { status: 400, data: { detail: "A Domain called 'Azure' already exists." } } });
    renderPage();
    await user.type(await screen.findByLabelText(/^Name/), 'azure');
    await user.click(screen.getByRole('button', { name: 'Create Domain' }));
    expect(await screen.findByText("A Domain called 'Azure' already exists.")).toBeInTheDocument();
  });

  it('puts a preparation in a Domain and makes one standalone, saying what was archived', async () => {
    const user = userEvent.setup();
    api.setSubjectLearningDomain.mockResolvedValueOnce({ subject_id: 4, learning_domain_id: 1, enrolments_archived: 0 });
    renderPage();
    const azure = await screen.findByRole('region', { name: 'Azure' });
    await user.selectOptions(within(azure).getByLabelText('Add a preparation to Azure'), '4');
    await user.click(within(azure).getByRole('button', { name: 'Move here' }));
    await waitFor(() => expect(api.setSubjectLearningDomain).toHaveBeenCalledWith(4, 1));
    expect(await screen.findByText('CCDAK is in Azure.')).toBeInTheDocument();

    api.setSubjectLearningDomain.mockResolvedValueOnce({ subject_id: 6, learning_domain_id: null, enrolments_archived: 1 });
    await user.click(within(azure).getByRole('button', { name: 'Make standalone' }));
    await waitFor(() => expect(api.setSubjectLearningDomain).toHaveBeenCalledWith(6, null));
    expect(await screen.findByText(/ADF is standalone. 1 roadmap it had only through Azure is archived/)).toBeInTheDocument();
  });

  it("updates a Domain's guide only after naming who moves with it", async () => {
    const user = userEvent.setup();
    api.getPackFollowers.mockResolvedValue({
      learning_domain_id: 1, pack_id: 'adf', domain_version: 2,
      following: [{ subject_id: 4, name: 'CCDAK', kind: 'certification' }],
      overriding: [{ subject_id: 6, name: 'ADF', kind: 'skill', own_version: 1 }],
    });
    api.upgradeDomainContentPack.mockResolvedValue({ ...ADF_PIN, pack_version: 3 });
    renderPage();
    const azure = await screen.findByRole('region', { name: 'Azure' });
    await user.click(await within(azure).findByRole('button', { name: 'Update to version 3' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Moves to version 3 too: CCDAK/)).toBeInTheDocument();
    expect(api.upgradeDomainContentPack).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: /Update/ }));
    await waitFor(() => expect(api.upgradeDomainContentPack).toHaveBeenCalledWith(1, 'adf', 3));
  });

  // Review, Phase 1: this screen is about the Domains, so a preparation that happens to be open must
  // not lend its name to a Domain's preview -- at the version it reads itself, that is no preview.
  it("with a preparation open, a Domain's previews stay the Domain's, and My Preparations keeps it", async () => {
    mockHeader = { selectedId: 6, context: { kind: 'domain', id: 1 } };
    try {
      api.getPackFollowers.mockResolvedValue({ learning_domain_id: 1, pack_id: 'adf', domain_version: 2, following: [], overriding: [] });
      const user = userEvent.setup();
      renderPage();
      expect(await screen.findByRole('link', { name: 'My Preparations' })).toHaveAttribute('href', '/preparations?prep=6');
      const azure = await screen.findByRole('region', { name: 'Azure' });
      expect(await within(azure).findByRole('link', { name: 'Preview version 3' })).toHaveAttribute('href', '/learn/guides/adf?preview=3');
      await user.click(within(azure).getByRole('button', { name: 'Update to version 3' }));
      expect(within(await screen.findByRole('dialog')).getByRole('link', { name: 'Preview version 3 first' }))
        .toHaveAttribute('href', '/learn/guides/adf?preview=3');
    } finally {
      mockHeader = {};
    }
  });

  it('says before a delete whether the Domain is kept as a tombstone, and deletes on confirm', async () => {
    const user = userEvent.setup();
    api.getLearningDomainDeletePreview.mockResolvedValue({
      learning_domain_id: 1, name: 'Azure', outcome: 'tombstone',
      history: { enrolments: 1, learning_attempts: 0, interview_questions: 0, chapter_reads: 2, curriculum_changes: 0 },
      tracks_made_standalone: ['ADF'], pins_removed: 1, associations_removed: 0, enrolments_archived: 1, track_enrolments_archived: 0,
    });
    api.deleteLearningDomain.mockResolvedValue({
      learning_domain_id: 1, name: 'Azure', outcome: 'tombstoned', tracks_made_standalone: ['ADF'],
      pins_removed: 1, associations_removed: 0, enrolments_archived: 1, track_enrolments_archived: 0,
    });
    renderPage();
    const azure = await screen.findByRole('region', { name: 'Azure' });
    await user.click(within(azure).getByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('ADF becomes standalone, with all of its own history.')).toBeInTheDocument();
    expect(within(dialog).getByText(/1 roadmap enrolment and 2 chapter marks\), so it is kept read-only/)).toBeInTheDocument();
    expect(api.deleteLearningDomain).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Delete Domain' }));
    await waitFor(() => expect(api.deleteLearningDomain).toHaveBeenCalledWith(1));
    expect(await screen.findByText(/Azure is deleted and kept read-only/)).toBeInTheDocument();
  });
});

describe('DomainsPage: reloads arriving out of order', () => {
  it('shows the latest reload, not an earlier one that answers late', async () => {
    const user = userEvent.setup();
    renderPage();
    const azure = await screen.findByRole('region', { name: 'Azure' });

    // First change: its reload hangs. Second change: its reload answers at once.
    let releaseFirst: (v: unknown) => void = () => {};
    api.getLearningDomains.mockReturnValueOnce(new Promise((r) => { releaseFirst = r; }));
    api.setSubjectLearningDomain.mockResolvedValue({ subject_id: 4, learning_domain_id: 1, enrolments_archived: 0 });
    await user.selectOptions(within(azure).getByLabelText('Add a preparation to Azure'), '4');
    await user.click(within(azure).getByRole('button', { name: 'Move here' }));
    await waitFor(() => expect(api.setSubjectLearningDomain).toHaveBeenCalledTimes(1));

    api.getLearningDomains.mockResolvedValueOnce([{ ...AZURE, name: 'Azure', description: 'Newest' }, OLD]);
    await user.click(screen.getAllByRole('button', { name: 'Rename' })[0]);
    api.updateLearningDomain.mockResolvedValue({ ...AZURE, description: 'Newest' });
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/Newest/)).toBeInTheDocument();

    releaseFirst([{ ...AZURE, description: 'Stale' }, OLD]);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText(/Stale/)).not.toBeInTheDocument();
    expect(screen.getByText(/Newest/)).toBeInTheDocument();
  });
});

describe('deletePreviewLines', () => {
  it('says a Domain with no history is removed, and that guides and roadmaps stay', () => {
    const lines = deletePreviewLines({
      learning_domain_id: 1, name: 'Empty', outcome: 'delete',
      history: { enrolments: 0, learning_attempts: 0, interview_questions: 0, chapter_reads: 0, curriculum_changes: 0 },
      tracks_made_standalone: [], pins_removed: 2, associations_removed: 1, enrolments_archived: 0, track_enrolments_archived: 2,
    });
    expect(lines).toEqual([
      'It holds no preparations.',
      'Its 2 guide pins and 1 roadmap association are removed. The guides and roadmaps themselves stay.',
      '2 roadmaps its preparations had only through it are archived; Restore on the Roadmaps screen brings them back.',
      'It has no history of its own, so it is removed completely.',
    ]);
  });
});

describe('DomainsPage, opened at a Domain (Domain navigation Phase 3)', () => {
  const BETA = { ...AZURE, id: 3, name: 'Beta', description: null, tracks: [] };
  const renderAt = (entry: string) => render(<MemoryRouter initialEntries={[entry]}><DomainsPage /></MemoryRouter>);
  let scrolled: Element[] = [];
  beforeEach(() => {
    scrolled = [];
    api.getLearningDomains.mockResolvedValue([AZURE, BETA, OLD]);
    Element.prototype.scrollIntoView = vi.fn(function (this: Element) { scrolled.push(this); });
  });
  // jsdom has no scrollIntoView: the stand-in leaves with this block.
  afterEach(() => { delete (Element.prototype as Partial<Element>).scrollIntoView; });

  it("opening /domains#domain-<id> scrolls to and focuses that Domain's panel", async () => {
    renderAt('/domains#domain-3');
    const panel = await screen.findByRole('region', { name: 'Beta' });
    await waitFor(() => expect(document.activeElement).toBe(panel));
    expect(panel).toHaveAttribute('id', 'domain-3');
    expect(scrolled).toEqual([panel]);
  });

  it('an unknown hash focuses nothing', async () => {
    renderAt('/domains#domain-999');
    await screen.findByRole('region', { name: 'Beta' });
    await new Promise((r) => setTimeout(r, 20));
    expect(scrolled).toEqual([]);
    expect(document.activeElement).toBe(document.body);
  });
});
