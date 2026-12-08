// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { PreparationEditPage } from './PreparationEditPage';

const api = {
  getSubject: vi.fn(), getSubjectDeletePreview: vi.fn(), deleteSubject: vi.fn(), archiveSubject: vi.fn(),
  getContentPacks: vi.fn(),
};
vi.mock('../services/api', () => ({
  getSubject: (...a: any[]) => api.getSubject(...a),
  getSubjectDeletePreview: (...a: any[]) => api.getSubjectDeletePreview(...a),
  deleteSubject: (...a: any[]) => api.deleteSubject(...a),
  archiveSubject: (...a: any[]) => api.archiveSubject(...a),
  getContentPacks: (...a: any[]) => api.getContentPacks(...a),
  updateSubject: vi.fn(), attachContentPack: vi.fn(), detachContentPack: vi.fn(), upgradeContentPack: vi.fn(),
}));

const refresh = vi.fn();
vi.mock('../context/PreparationContext', () => ({
  usePreparation: () => ({ refresh }),
}));

const ADF = {
  id: 6, name: 'ADF', slug: 'adf', kind: 'certification', description: null, is_archived: false, display_order: 1,
  question_count: 0, exam_question_count: null, exam_minutes: null, pass_mark: null, has_exam_profile: false,
  readiness: { state: 'needs_evaluation', mock_count: 0, pass_mark: null, recent_scores: [], is_stale: false, domains: [], weakest_domain: null, blockers: [] },
};

const counts = (over: object = {}) => ({
  questions: 0, exam_sessions: 0, enrolments_active: 1, enrolments_archived: 1, topics_in_progress: 2,
  topics_completed: 1, demonstrations: 1, section_reads: 0, private_sections: 15, pins: 1,
  learning_attempts_unlinked: 4, interview_questions_unlinked: 0, ...over,
});
const preview = (token: string, over: object = {}) => ({ ...counts(over), subject_id: 6, subject_name: 'ADF', preview_token: token });

const renderPage = () => render(
  <MemoryRouter initialEntries={['/preparations/6/edit']}>
    <Routes>
      <Route path="/preparations/:subjectId/edit" element={<PreparationEditPage />} />
      <Route path="/preparations" element={<div>Preparations list</div>} />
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
