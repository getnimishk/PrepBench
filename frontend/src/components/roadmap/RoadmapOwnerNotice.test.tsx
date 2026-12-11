// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { RoadmapOwnerNotice } from './RoadmapOwnerNotice';
import type { RoadmapStatusHere } from '../../types/roadmap';

const openPreparation = vi.fn();
let selectedId: number | null = 6;
import { withActive } from '../../test/activeContext';
vi.mock('../../context/PreparationContext', () => ({
  usePreparation: () => withActive(({
    selectedId,
    openPreparation,
    preparations: [{ id: 2, name: 'Databricks Data Platform' }, { id: 6, name: 'ADF' }],
  })),
}));

const associateRoadmap = vi.fn();
const startRoadmap = vi.fn();
vi.mock('../../services/api', () => ({
  associateRoadmap: (...a: unknown[]) => associateRoadmap(...a),
  startRoadmap: (...a: unknown[]) => startRoadmap(...a),
}));

const renderNotice = (status: RoadmapStatusHere | null, associated: number[] = [], onChanged = vi.fn()) => render(
  <MemoryRouter initialEntries={['/roadmaps/11']}>
    <RoadmapOwnerNotice roadmap={{ id: 11, status_here: status, associated_subject_ids: associated }} onChanged={onChanged} />
  </MemoryRouter>,
);

beforeEach(() => {
  openPreparation.mockReset();
  associateRoadmap.mockReset().mockResolvedValue({});
  startRoadmap.mockReset().mockResolvedValue({});
  selectedId = 6;
});

describe('RoadmapOwnerNotice', () => {
  it("says whose roadmap this is when it is another preparation's, and switches only when asked", async () => {
    renderNotice(null, [2]);
    expect(screen.getByRole('status')).toHaveTextContent('This roadmap belongs to Databricks Data Platform, not ADF.');
    expect(screen.getByRole('link', { name: "Open ADF's roadmaps" })).toHaveAttribute('href', '/roadmaps');
    expect(openPreparation).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Switch to Databricks Data Platform' }));
    // Opens the same roadmap for its owner by address; the resolver asks if that is elsewhere.
    expect(openPreparation).toHaveBeenCalledWith(2, '/roadmaps/11');
  });

  it('says nothing when the roadmap is started here, or nothing is picked', () => {
    const { rerender } = renderNotice('active', [6]);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    selectedId = null;
    rerender(
      <MemoryRouter><RoadmapOwnerNotice roadmap={{ id: 11, status_here: null, associated_subject_ids: [2] }} /></MemoryRouter>,
    );
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('offers no switch to an owner that is not in the picker (archived)', () => {
    renderNotice(null, [9]);
    expect(screen.getByRole('status')).toHaveTextContent('This roadmap belongs to another preparation, not ADF.');
    expect(screen.queryByRole('button', { name: /Switch to/ })).not.toBeInTheDocument();
  });

  it('restores a roadmap stopped here, with its progress kept', async () => {
    const onChanged = vi.fn();
    renderNotice('archived', [6], onChanged);
    expect(screen.getByRole('status')).toHaveTextContent('You stopped this roadmap in ADF.');
    await userEvent.click(screen.getByRole('button', { name: 'Restore' }));
    expect(startRoadmap).toHaveBeenCalledWith(11, 6);
    expect(associateRoadmap).not.toHaveBeenCalled();
    expect(onChanged).toHaveBeenCalled();
  });

  it('links a roadmap unlinked since it was stopped before restoring it', async () => {
    renderNotice('archived', [2]);
    await userEvent.click(screen.getByRole('button', { name: 'Restore' }));
    expect(associateRoadmap).toHaveBeenCalledWith(11, 6);
    expect(startRoadmap).toHaveBeenCalledWith(11, 6);
    expect(associateRoadmap.mock.invocationCallOrder[0]).toBeLessThan(startRoadmap.mock.invocationCallOrder[0]);
  });

  it('starts an available roadmap here, and links a loose one first', async () => {
    const { unmount } = renderNotice('available', [6]);
    expect(screen.getByRole('status')).toHaveTextContent('Not started in ADF.');
    await userEvent.click(screen.getByRole('button', { name: 'Start here' }));
    expect(startRoadmap).toHaveBeenCalledWith(11, 6);
    unmount();

    renderNotice('unassociated', []);
    await userEvent.click(screen.getByRole('button', { name: 'Link to ADF and start' }));
    expect(associateRoadmap).toHaveBeenCalledWith(11, 6);
    expect(startRoadmap).toHaveBeenCalledTimes(2);
  });

  it('says so when starting fails, and changes nothing', async () => {
    startRoadmap.mockRejectedValueOnce(new Error('nope'));
    const onChanged = vi.fn();
    renderNotice('available', [6], onChanged);
    await userEvent.click(screen.getByRole('button', { name: 'Start here' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Could not start this roadmap here/);
    expect(onChanged).not.toHaveBeenCalled();
  });
});
