// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { PreparationEditPage } from './PreparationEditPage';

const api = {
  getSubject: vi.fn(), getSubjectDeletePreview: vi.fn(), deleteSubject: vi.fn(), archiveSubject: vi.fn(),
  getContentPacks: vi.fn(), attachContentPack: vi.fn(), detachContentPack: vi.fn(), upgradeContentPack: vi.fn(),
};
vi.mock('../services/api', () => ({
  getSubject: (...a: any[]) => api.getSubject(...a),
  getSubjectDeletePreview: (...a: any[]) => api.getSubjectDeletePreview(...a),
  deleteSubject: (...a: any[]) => api.deleteSubject(...a),
  archiveSubject: (...a: any[]) => api.archiveSubject(...a),
  getContentPacks: (...a: any[]) => api.getContentPacks(...a),
  attachContentPack: (...a: any[]) => api.attachContentPack(...a),
  detachContentPack: (...a: any[]) => api.detachContentPack(...a),
  upgradeContentPack: (...a: any[]) => api.upgradeContentPack(...a),
  updateSubject: vi.fn(),
}));

const refresh = vi.fn();
/** Where the learner works; nothing is open in the editor itself. */
let mockHeader: Record<string, unknown> = {};
vi.mock('../context/PreparationContext', () => ({
  usePreparation: () => ({ refresh, ...mockHeader }),
}));

const ADF = {
  id: 6, name: 'ADF', slug: 'adf', kind: 'certification', description: null, is_archived: false, display_order: 1,
  question_count: 0, exam_question_count: null, exam_minutes: null, pass_mark: null, has_exam_profile: false,
  readiness: { state: 'needs_evaluation', mock_count: 0, pass_mark: null, recent_scores: [], is_stale: false, domains: [], weakest_domain: null, blockers: [] },
};

const counts = (over: object = {}) => ({
  questions: 0, exam_sessions: 0, enrolments_active: 1, enrolments_archived: 1, topics_in_progress: 2,
  topics_completed: 1, demonstrations: 1, section_reads: 0, private_sections: 15, chapter_reads: 0, pins: 1,
  learning_attempts_unlinked: 4, interview_questions_unlinked: 0, ...over,
});
const preview = (token: string, over: object = {}) => ({ ...counts(over), subject_id: 6, subject_name: 'ADF', preview_token: token });

const PreparationsStub = () => <div>Preparations list<output data-testid="search">{useLocation().search}</output></div>;

const renderPage = () => render(
  <MemoryRouter initialEntries={['/preparations/6/edit']}>
    <Routes>
      <Route path="/preparations/:subjectId/edit" element={<PreparationEditPage />} />
      <Route path="/preparations" element={<PreparationsStub />} />
    </Routes>
  </MemoryRouter>,
);

const openDelete = async () => {
  const user = userEvent.setup();
  renderPage();
  await user.click(await screen.findByRole('button', { name: 'Delete' }));
  return { user, dialog: await screen.findByRole('dialog') };
};

beforeEach(() => {
  Object.values(api).forEach((fn) => fn.mockReset());
  refresh.mockReset().mockResolvedValue(undefined);
  api.getSubject.mockResolvedValue(ADF);
  api.getContentPacks.mockResolvedValue([]);
  api.getSubjectDeletePreview.mockResolvedValue(preview('t1'));
  api.deleteSubject.mockResolvedValue({ ...counts(), deleted_subject_id: 6, deleted_subject_name: 'ADF' });
});

// The learner's audit rule (2026-12-12): links to pages that open without asking keep the open
// preparation -- but not one that has just been deleted.
describe('PreparationEditPage: where it leaves the learner, inside a Domain', () => {
  const inDomain = (selectedId: number | null) => { mockHeader = { selectedId, context: { kind: 'domain', id: 2 } }; };
  afterEach(() => { mockHeader = {}; });
  const deleteIt = async () => {
    const { user, dialog } = await openDelete();
    await user.type(within(dialog).getByRole('textbox'), 'ADF');
    await user.click(within(dialog).getByRole('button', { name: 'Delete permanently' }));
    expect(await screen.findByText('Preparations list')).toBeInTheDocument();
  };

  it('keeps the open preparation after cancelling, and after deleting another one', async () => {
    inDomain(7);
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: '← Cancel' }));
    expect(screen.getByTestId('search')).toHaveTextContent('?prep=7');
    cleanup();
    await deleteIt();
    expect(screen.getByTestId('search')).toHaveTextContent('?prep=7');
  });

  it('names none after deleting the open one', async () => {
    inDomain(6);
    await deleteIt();
    expect(screen.getByTestId('search')).toBeEmptyDOMElement();
  });
});

describe('PreparationEditPage: a certification with no guide', () => {
  it('says a certification reads guides through its Domain, and links to Domains', async () => {
    renderPage();
    expect(await screen.findByText(/This certification has no guide. A certification reads guides through its Domain/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Domains' })).toHaveAttribute('href', '/domains');
    expect(screen.queryByRole('region', { name: 'Content packs' })).not.toBeInTheDocument();
  });
});

describe('PreparationEditPage: deleting a preparation (Domains spec §6.6)', () => {
  it('lists what the server says the delete removes, and what it keeps', async () => {
    const { dialog } = await openDelete();
    const removed = await within(dialog).findByRole('list', { name: 'What is removed' });
    expect(within(removed).getByText('its progress on 2 roadmaps (1 stopped)')).toBeInTheDocument();
    expect(within(removed).getByText('15 private guide sections')).toBeInTheDocument();
    expect(within(removed).queryByText(/question/)).not.toBeInTheDocument();
    expect(within(dialog).getByText(/Kept but no longer linked to it: 4 lab or scenario attempts/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Roadmaps themselves/)).toBeInTheDocument();
    expect(api.getSubjectDeletePreview).toHaveBeenCalledWith(6);
  });

  it('deletes only with the typed name, sending back the preview token', async () => {
    const { user, dialog } = await openDelete();
    const confirm = within(dialog).getByRole('button', { name: 'Delete permanently' });
    await within(dialog).findByRole('list', { name: 'What is removed' });
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByLabelText('Preparation name'), 'ADF');
    await user.click(confirm);
    await waitFor(() => expect(api.deleteSubject).toHaveBeenCalledWith(6, 'ADF', 't1'));
    expect(await screen.findByText('Preparations list')).toBeInTheDocument();
  });

  it('offers no delete until the list has been read', async () => {
    api.getSubjectDeletePreview.mockReturnValue(new Promise(() => {}));
    const { user, dialog } = await openDelete();
    expect(within(dialog).getByText('Reading what would be removed…')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Preparation name'), 'ADF');
    expect(within(dialog).getByRole('button', { name: 'Delete permanently' })).toBeDisabled();
  });

  it('when the list changed since it was shown, deletes nothing and shows the new list', async () => {
    api.deleteSubject.mockRejectedValueOnce({ response: { status: 409, data: { detail: 'changed' } } });
    const { user, dialog } = await openDelete();
    await within(dialog).findByRole('list', { name: 'What is removed' });
    api.getSubjectDeletePreview.mockResolvedValue(preview('t2', { topics_in_progress: 3 }));
    await user.type(within(dialog).getByLabelText('Preparation name'), 'ADF');
    await user.click(within(dialog).getByRole('button', { name: 'Delete permanently' }));

    expect(await within(dialog).findByText(/changed after the list was shown, so nothing was deleted/)).toBeInTheDocument();
    expect(await within(dialog).findByText('4 topics marked in progress or completed')).toBeInTheDocument();
    expect(screen.queryByText('Preparations list')).not.toBeInTheDocument();

    // The typed name stays; confirming again sends the new token.
    await user.click(within(dialog).getByRole('button', { name: 'Delete permanently' }));
    await waitFor(() => expect(api.deleteSubject).toHaveBeenLastCalledWith(6, 'ADF', 't2'));
  });

  it('offers to archive instead, which keeps everything', async () => {
    api.archiveSubject.mockResolvedValue({ ...ADF, is_archived: true });
    const { user, dialog } = await openDelete();
    await user.click(within(dialog).getByRole('button', { name: 'Archive instead' }));
    await waitFor(() => expect(api.archiveSubject).toHaveBeenCalledWith(6, true));
    expect(api.deleteSubject).not.toHaveBeenCalled();
  });
});

describe('PreparationEditPage: guide versions (Domains spec §6.2)', () => {
  const pack = (extra: object = {}) => ({
    pack_id: 'adf', pack_version: 2, latest_version: 3, title: 'Azure Data Factory', chapter_count: 23,
    written_scenario_count: 18, source: 'own', origin: 'learner', domain_name: null, domain_version: null, ...extra,
  });
  const skill = (cp: object) => ({ ...ADF, kind: 'skill', content_packs: [cp] });

  // Review finding N1 (C1): the editor's address has no `?prep`, so inside a Domain its previews
  // opened as the Domain -- and the version the Domain pins is no preview there: it is live, and
  // a mark made in it is the Domain's.
  it('inside a Domain, both previews name the preparation being edited', async () => {
    mockHeader = { selectedId: null, context: { kind: 'domain', id: 2 } };
    try {
      api.getSubject.mockResolvedValue(skill(pack({ pack_version: 1, domain_name: 'Databricks', domain_version: 2, latest_version: 3 })));
      const user = userEvent.setup();
      renderPage();
      expect(await screen.findByRole('link', { name: 'Preview version 3' })).toHaveAttribute('href', '/learn/guides/adf?preview=3&prep=6');
      await user.click(screen.getByRole('button', { name: /^Follow Databricks/ }));
      const dialog = await screen.findByRole('dialog', { name: 'Follow Databricks for Azure Data Factory?' });
      expect(within(dialog).getByRole('link', { name: 'Preview version 2 first' })).toHaveAttribute('href', '/learn/guides/adf?preview=2&prep=6');
    } finally {
      mockHeader = {};
    }
  });

  it('asks before an update, saying what starts fresh and offering a preview first', async () => {
    api.getSubject.mockResolvedValue(skill(pack()));
    api.upgradeContentPack.mockResolvedValue(pack({ pack_version: 3 }));
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByRole('link', { name: 'Preview version 3' })).toHaveAttribute('href', '/learn/guides/adf?preview=3&prep=6');
    await user.click(screen.getByRole('button', { name: 'Update to version 3' }));
    const dialog = await screen.findByRole('dialog', { name: 'Update Azure Data Factory to version 3?' });
    expect(within(dialog).getByText(/Scenario checks start fresh under version 3/)).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Preview version 3 first' })).toHaveAttribute('href', '/learn/guides/adf?preview=3&prep=6');
    expect(api.upgradeContentPack).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Update to version 3' }));
    await waitFor(() => expect(api.upgradeContentPack).toHaveBeenCalledWith(6, 'adf', 3));
    // The chosen preparation's record is read again, so the guide shows version 3 at once.
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("shows a Domain's pin as followed, and keeps that version here on request", async () => {
    api.getSubject.mockResolvedValue(skill(pack({ source: 'domain', domain_name: 'Azure', domain_version: 2 })));
    api.attachContentPack.mockResolvedValue(pack({ domain_name: 'Azure', domain_version: 2 }));
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText("From Azure: version 2. It follows the Domain's pin.")).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Detach' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Keep version 2 here' }));
    await waitFor(() => expect(api.attachContentPack).toHaveBeenCalledWith(6, 'adf', 2));
  });

  it('drops an own pin only after saying which Domain version it follows next', async () => {
    api.getSubject.mockResolvedValue(skill(pack({ pack_version: 1, domain_name: 'Azure', domain_version: 3 })));
    api.detachContentPack.mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('Its own pin, version 1; Azure pins version 3.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Follow Azure' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/reads Azure's version 3 from now on/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Follow Azure' }));
    await waitFor(() => expect(api.detachContentPack).toHaveBeenCalledWith(6, 'adf'));
  });

  it("shows a certification's Domain guide read-only, with nothing to attach", async () => {
    api.getSubject.mockResolvedValue({ ...ADF, content_packs: [pack({ source: 'domain', domain_name: 'Azure', domain_version: 2 })] });
    api.getContentPacks.mockResolvedValue([{ pack_id: 'kafka', latest_version: 2, title: 'Apache Kafka', summary: 's', chapter_count: 21, scenario_count: 18, written_scenario_count: 18 }]);
    renderPage();

    expect(await screen.findByText("From Azure: version 2. It follows the Domain's pin.")).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Keep version/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Attach' })).not.toBeInTheDocument();
  });
});
