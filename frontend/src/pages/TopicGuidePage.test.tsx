// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { TopicGuidePage } from './TopicGuidePage';

const api = {
  getRoadmap: vi.fn(), getTopicGuide: vi.fn(), updateTopicGuideSection: vi.fn(), addTopicGuideSection: vi.fn(),
  shareTopicGuideSection: vi.fn(), setTopicGuideSectionRead: vi.fn(),
};
let selectedId: number | null = null;
import { withActive } from '../test/activeContext';
vi.mock('../context/PreparationContext', () => ({
  usePreparation: () => withActive(({ selectedId, preparations: [{ id: 6, name: 'ADF' }, { id: 1, name: 'Scrum / PSM I', slug: 'psm-i' }] })),
}));
vi.mock('../services/api', () => ({
  getRoadmap: (...a: unknown[]) => api.getRoadmap(...a),
  getTopicGuide: (...a: unknown[]) => api.getTopicGuide(...a),
  updateTopicGuideSection: (...a: unknown[]) => api.updateTopicGuideSection(...a),
  addTopicGuideSection: (...a: unknown[]) => api.addTopicGuideSection(...a),
  deleteTopicGuideSection: vi.fn(),
  draftTopicGuide: vi.fn(),
  setTopicGuideSectionRead: (...a: unknown[]) => api.setTopicGuideSectionRead(...a),
  shareTopicGuideSection: (...a: unknown[]) => api.shareTopicGuideSection(...a),
}));

const section = (over: object) => ({
  id: 41, topic_id: 7, order_index: 0, title: 'What an agent is', body: 'A loop that acts.', example: null,
  common_mistake: null, check_question: null, check_answer: null, source: 'learner', generated_by: null,
  edited_at: null, read_at: null, created_at: '2026-10-01T00:00:00', updated_at: '2026-10-01T00:00:00', ...over,
});

const guide = (sections: object[]) => ({ sections, read_count: 0, drafting_available: false, drafting_unavailable_reason: 'No AI provider.', mapped_chapters: [] });

const renderPage = () => render(
  <MemoryRouter initialEntries={['/roadmaps/5/topics/7/guide']}>
    <Routes>
      <Route path="/roadmaps/:roadmapId/topics/:topicId/guide" element={<TopicGuidePage />} />
    </Routes>
  </MemoryRouter>,
);

beforeEach(() => {
  Object.values(api).forEach((fn) => fn.mockReset());
  selectedId = null;
  api.setTopicGuideSectionRead.mockResolvedValue({});
  api.shareTopicGuideSection.mockResolvedValue({});
  api.getRoadmap.mockResolvedValue({
    id: 5, title: 'Agentic AI', phases: [{ id: 1, name: 'Agents', topics: [{ id: 7, title: 'Agents', status: 'not_started', progress_percentage: 0 }] }],
  });
});

describe('TopicGuidePage -- who wrote a section (Phase 7, D2)', () => {
  it.each([
    [{ source: 'course' }, 'Course lesson'],
    [{ source: 'course', edited_at: '2026-10-02T00:00:00' }, 'Course lesson, edited by you'],
    [{ source: 'learner' }, 'Written by you'],
  ])('labels %o as "%s"', async (over, label) => {
    api.getTopicGuide.mockResolvedValue(guide([section(over)]));
    renderPage();
    expect(await screen.findByText(label)).toBeInTheDocument();
  });

  it('keeps a course lesson a course lesson when its text is edited -- source is not sent', async () => {
    const user = userEvent.setup();
    api.getTopicGuide.mockResolvedValue(guide([section({ source: 'course' })]));
    api.updateTopicGuideSection.mockResolvedValue(section({ source: 'course', edited_at: '2026-10-02T00:00:00' }));
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    expect(screen.getByRole('checkbox', { name: /This is a course lesson/ })).toBeChecked();
    await user.type(screen.getByLabelText(/Explanation/), ' More.');
    await user.click(screen.getByRole('button', { name: 'Save section' }));

    await waitFor(() => expect(api.updateTopicGuideSection).toHaveBeenCalled());
    const payload = api.updateTopicGuideSection.mock.calls[0][3];
    expect(payload).not.toHaveProperty('source');
    expect(payload.body).toBe('A loop that acts. More.');
  });

  it('lets the learner confirm one section is a course lesson, sending only that change of label', async () => {
    const user = userEvent.setup();
    api.getTopicGuide.mockResolvedValue(guide([section({ source: 'learner' })]));
    api.updateTopicGuideSection.mockResolvedValue(section({ source: 'course' }));
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    await user.click(screen.getByRole('checkbox', { name: /This is a course lesson/ }));
    await user.click(screen.getByRole('button', { name: 'Save section' }));

    await waitFor(() => expect(api.updateTopicGuideSection).toHaveBeenCalledWith(5, 7, 41, expect.objectContaining({ source: 'course' }), null));
  });

  it('never offers to relabel an AI draft', async () => {
    const user = userEvent.setup();
    api.getTopicGuide.mockResolvedValue(guide([section({ source: 'ai', generated_by: 'ollama' })]));
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    expect(screen.queryByRole('checkbox', { name: /This is a course lesson/ })).not.toBeInTheDocument();
    expect(screen.getByText(/drafted by AI/)).toBeInTheDocument();
  });
});

describe('TopicGuidePage -- the Chart Sandbox is Scrum\'s own', () => {
  it.each([
    ['PSM I', 1, true],
    ['another subject', 6, false],
    ['nothing chosen', null, true],
  ])('%s', async (_name, id, offered) => {
    selectedId = id;
    for (const sections of [[section({})], []]) {
      api.getTopicGuide.mockResolvedValue(guide(sections));
      const { unmount } = renderPage();
      await screen.findByText(sections.length ? 'Written by you' : 'No study guide yet');
      expect(screen.queryAllByRole('link', { name: 'Open the Chart Sandbox' })).toHaveLength(offered ? 1 : 0);
      unmount();
    }
  });
});

describe('TopicGuidePage -- sections and reads per preparation (Domains, phase B)', () => {
  const started = { status_here: 'active', enrolment_id: 70, associated_subject_ids: [6] };
  const startedRoadmap = () => ({
    id: 5, title: 'Agentic AI', ...started,
    phases: [{ id: 1, name: 'Agents', topics: [{ id: 7, title: 'Agents', status: 'not_started', progress_percentage: 0 }] }],
  });

  it("marks a private section as only this preparation's, and shares it when asked", async () => {
    const user = userEvent.setup();
    selectedId = 6;
    api.getRoadmap.mockResolvedValue(startedRoadmap());
    api.getTopicGuide.mockResolvedValue({ ...guide([section({ enrolment_id: 70 })]), enrolment_id: 70 });
    renderPage();

    expect(await screen.findByText('Only in ADF')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Share with every preparation' }));
    await waitFor(() => expect(api.shareTopicGuideSection).toHaveBeenCalledWith(5, 7, 41, 6));
    expect(await screen.findByText(/every preparation using this roadmap now sees this section/)).toBeInTheDocument();
  });

  it('writes a new section privately in this preparation, and says so', async () => {
    const user = userEvent.setup();
    selectedId = 6;
    api.getRoadmap.mockResolvedValue(startedRoadmap());
    api.getTopicGuide.mockResolvedValue({ ...guide([]), enrolment_id: 70 });
    api.addTopicGuideSection.mockResolvedValue(section({ enrolment_id: 70 }));
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Write a section' }));
    expect(screen.getByText(/Saved only in ADF/)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Title/), 'Mine');
    await user.type(screen.getByLabelText(/Explanation/), 'My words.');
    await user.click(screen.getByRole('button', { name: 'Save section' }));
    await waitFor(() => expect(api.addTopicGuideSection).toHaveBeenCalledWith(
      5, 7, expect.objectContaining({ title: 'Mine', enrolment_id: 70 }), 6,
    ));
  });

  it('with no preparation picked, writes a section every preparation sees', async () => {
    const user = userEvent.setup();
    api.getTopicGuide.mockResolvedValue({ ...guide([]), enrolment_id: null });
    api.addTopicGuideSection.mockResolvedValue(section({}));
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Write a section' }));
    expect(screen.queryByText(/Saved only in/)).not.toBeInTheDocument();
    await user.type(screen.getByLabelText(/Title/), 'Shared');
    await user.type(screen.getByLabelText(/Explanation/), 'For all.');
    await user.click(screen.getByRole('button', { name: 'Save section' }));
    await waitFor(() => expect(api.addTopicGuideSection).toHaveBeenCalled());
    expect(api.addTopicGuideSection.mock.calls[0][2]).not.toHaveProperty('enrolment_id');
  });

  it('offers no share for a section every preparation already sees', async () => {
    selectedId = 6;
    api.getRoadmap.mockResolvedValue(startedRoadmap());
    api.getTopicGuide.mockResolvedValue({ ...guide([section({ enrolment_id: null })]), enrolment_id: 70 });
    renderPage();
    await screen.findByText('Written by you');
    expect(screen.queryByText('Only in ADF')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Share with every preparation' })).not.toBeInTheDocument();
  });

  it("records a read in this preparation's enrolment", async () => {
    const user = userEvent.setup();
    selectedId = 6;
    api.getRoadmap.mockResolvedValue(startedRoadmap());
    api.getTopicGuide.mockResolvedValue({ ...guide([section({})]), enrolment_id: 70 });
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'I have read this' }));
    await waitFor(() => expect(api.setTopicGuideSectionRead).toHaveBeenCalledWith(5, 70, 41, true, 6));
  });

  it('with the roadmap not started here, has nowhere to record a read and says why', async () => {
    api.getTopicGuide.mockResolvedValue({ ...guide([section({})]), enrolment_id: null });
    renderPage();
    const read = await screen.findByRole('button', { name: 'I have read this' });
    expect(read).toBeDisabled();
    expect(read).toHaveAttribute('title', expect.stringMatching(/Start this roadmap in a preparation/));
    expect(api.setTopicGuideSectionRead).not.toHaveBeenCalled();
  });
});

describe('TopicGuidePage: shared section edits (Domains spec §6.5)', () => {
  it('sends the revision the edit is based on, and asks first when the section is shared by two preparations', async () => {
    const user = userEvent.setup();
    api.getRoadmap.mockResolvedValue({
      id: 5, title: 'Agentic AI', used_by: ['ADF', 'Azure'],
      phases: [{ id: 1, name: 'Agents', topics: [{ id: 7, title: 'Agents', status: 'not_started', progress_percentage: 0 }] }],
    });
    api.getTopicGuide.mockResolvedValue(guide([section({ revision: 3, enrolment_id: null })]));
    api.updateTopicGuideSection.mockResolvedValue(section({ revision: 4 }));
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    await user.type(screen.getByLabelText(/Explanation/), ' More.');
    await user.click(screen.getByRole('button', { name: 'Save section' }));

    const dialog = await screen.findByRole('dialog', { name: 'Change it for every preparation?' });
    expect(within(dialog).getByText(/ADF and Azure use this roadmap/)).toBeInTheDocument();
    expect(api.updateTopicGuideSection).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Save for all' }));
    await waitFor(() => expect(api.updateTopicGuideSection).toHaveBeenCalledWith(
      5, 7, 41, expect.objectContaining({ revision: 3, body: 'A loop that acts. More.' }), null,
    ));
  });

  it('a stale save keeps the edit open and offers the latest text', async () => {
    const user = userEvent.setup();
    api.getTopicGuide.mockResolvedValue(guide([section({ revision: 1 })]));
    api.updateTopicGuideSection.mockRejectedValue({
      isAxiosError: true,
      response: { status: 409, data: { detail: 'This section was changed somewhere else after you opened it, so your change was not saved.' } },
    });
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    await user.type(screen.getByLabelText(/Explanation/), ' Mine.');
    await user.click(screen.getByRole('button', { name: 'Save section' }));

    expect(await screen.findByText(/changed somewhere else after you opened it/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Explanation/)).toHaveValue('A loop that acts. Mine.');

    api.getTopicGuide.mockResolvedValue(guide([section({ revision: 2, body: 'Their text.' })]));
    await user.click(screen.getByRole('button', { name: 'Load the latest' }));
    await waitFor(() => expect(screen.getByLabelText(/Explanation/)).toHaveValue('Their text.'));
  });
});
