// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { UNASSIGNED_CAPABILITIES } from '../../services/capabilities';
import type { SubjectCapabilityProfile } from '../../types/capabilities';

const getScopedRoadmaps = vi.fn();
const getRoadmap = vi.fn();
vi.mock('../../services/api', () => ({
  getScopedRoadmaps: (...a: any[]) => getScopedRoadmaps(...a),
  getRoadmap: (...a: any[]) => getRoadmap(...a),
}));

import { DomainHome } from './DomainHome';

const progress = (completed: number, total: number) => ({
  total_topics: total, not_started_count: total - completed, in_progress_count: 0, completed_count: completed,
  skipped_count: 0, completion_percentage: 0, hours_percentage: null, total_estimated_hours: 0, completed_estimated_hours: 0,
});
const roadmap = (id: number, title: string, status: string, completed = 0, total = 4) => ({
  id, title, status_here: status, associated_subject_ids: [], enrolment_id: status === 'active' ? 900 + id : null,
  phase_count: 1, progress: progress(completed, total), updated_at: '2026-12-01T00:00:00',
});
const detail = (id: number, title: string, topic: string) => ({
  ...roadmap(id, title, 'active'),
  phases: [{ id: 1, name: 'Basics', order_index: 0, topics: [
    { id: 10 + id, roadmap_id: id, phase_id: 1, title: topic, order_index: 0, status: 'in_progress', progress_percentage: 0 },
  ] }],
});

const DOMAIN = {
  id: 3, name: 'Azure Data Engineering', description: null, display_order: 0, created_at: '2026-12-01T00:00:00',
  deleted_at: null, tracks: [], pack_count: 1, roadmap_count: 1,
  content_packs: [{ pack_id: 'adf', pack_version: 3, title: 'Azure Data Factory', latest_version: 3 }],
  saved_answer_count: 0,
} as any;

const readiness = (state: string, mocks: number) => ({ state, mock_count: mocks, domains: [], weakest_domain: null }) as any;
const ADF = { id: 6, name: 'ADF', kind: 'skill', question_count: 0, readiness: readiness('needs_evaluation', 0), learning_domain_id: 3 } as any;
const DP203 = { id: 9, name: 'DP-203', kind: 'certification', question_count: 120, readiness: readiness('ready', 2), learning_domain_id: 3 } as any;

const show = (caps: SubjectCapabilityProfile = { ...UNASSIGNED_CAPABILITIES, scenarios: true, sayItAnswers: true, learningLabStatus: 'AVAILABLE' }) => {
  const onOpenTrack = vi.fn();
  render(
    <MemoryRouter>
      <DomainHome domain={DOMAIN} tracks={[ADF, DP203]} capabilities={caps} onOpenTrack={onOpenTrack} />
    </MemoryRouter>,
  );
  return onOpenTrack;
};

beforeEach(() => {
  getScopedRoadmaps.mockReset().mockImplementation(async (scope: any) => (
    typeof scope === 'object'
      ? [roadmap(1, 'Domain plan', 'active', 1, 4), roadmap(2, 'Linked plan', 'available'), roadmap(5, 'Loose plan', 'unassociated')]
      : scope === 6 ? [{ ...roadmap(7, 'ADF roadmap', 'active', 2, 8), associated_subject_ids: [6] }] : []
  ));
  getRoadmap.mockReset().mockImplementation(async (id: number) => (
    id === 1 ? detail(1, 'Domain plan', 'Pipelines') : detail(7, 'ADF roadmap', 'Triggers')
  ));
});

describe('a Domain’s Home', () => {
  it('lists the Domain’s own roadmaps with its own progress and next topic, never a loose one', async () => {
    show();
    const panel = await screen.findByRole('region', { name: 'Its roadmaps' });
    expect(await within(panel).findByText('1 of 4 topics completed here')).toBeInTheDocument();
    expect(await within(panel).findByRole('link', { name: 'Pipelines' })).toHaveAttribute('href', '/roadmaps/1/topics/11');
    expect(within(panel).getByText(/Linked, not started here/)).toBeInTheDocument();
    expect(within(panel).queryByText('Loose plan')).toBeNull();
    expect(getScopedRoadmaps).toHaveBeenCalledWith({ kind: 'domain', id: 3 });
    expect(getRoadmap).toHaveBeenCalledWith(1, { kind: 'domain', id: 3 });
  });

  it('shows its guides and the practice they open', async () => {
    show();
    expect(screen.getByRole('link', { name: 'Azure Data Factory' })).toHaveAttribute('href', '/learn/guides/adf');
    const practice = screen.getByRole('region', { name: 'Its practice' });
    expect(within(practice).getByRole('link', { name: 'Scenarios' })).toHaveAttribute('href', '/scenarios');
    expect(within(practice).getByRole('link', { name: 'Behaviour Lab' })).toHaveAttribute('href', '/lab/adf');
    expect(within(practice).getByRole('link', { name: 'Say-it answers' })).toHaveAttribute('href', '/say-it');
  });

  it('shows each preparation as itself, with a certification’s own verdict, and adds nothing up', async () => {
    const onOpenTrack = show();
    const tracks = screen.getByRole('region', { name: 'Each as itself' });
    const adf = within(tracks).getByRole('article', { name: 'ADF' });
    expect(await within(adf).findByText('ADF roadmap: 2 of 8 topics completed')).toBeInTheDocument();
    expect(await within(adf).findByText('Next: Triggers')).toBeInTheDocument();
    const cert = within(tracks).getByRole('article', { name: 'DP-203' });
    expect(within(cert).getByText('Verdict: READY')).toBeInTheDocument();
    expect(within(cert).getByText('No roadmap of its own.')).toBeInTheDocument();
    // No figure for the Domain as a whole.
    expect(screen.queryByText(/%/)).toBeNull();
    expect(screen.queryByText(/readiness/i)).toBeNull();

    await userEvent.click(within(adf).getByRole('button', { name: 'Open ADF' }));
    expect(onOpenTrack).toHaveBeenCalledWith(6);
  });

  it('says plainly when there is nothing to practise', () => {
    show({ ...UNASSIGNED_CAPABILITIES });
    expect(screen.getByText(/Nothing to practise here yet/)).toBeInTheDocument();
  });
});
