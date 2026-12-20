// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@mui/material';
import { DomainHome } from './DomainHome';
import { buildTheme } from '../../theme/theme';
import { UNASSIGNED_CAPABILITIES } from '../../services/capabilities';
import { cert, domain, skill } from '../../services/domainHome/fixtures';
import { withActive } from '../../test/activeContext';
import { resetDomainHomeApi } from '../../test/domainHomeApi';
import type { SubjectCapabilityProfile } from '../../types/capabilities';
import type { LearningDomain, Subject } from '../../types/subject';

vi.mock('../../services/api', async () => (await import('../../test/domainHomeApi')).apiModule);
const state: { prep: Record<string, unknown> } = { prep: {} };
vi.mock('../../context/PreparationContext', () => ({ usePreparation: () => withActive(state.prep) }));

const theme = buildTheme({ mode: 'light', textSize: 'standard', reduceMotion: 'always' });

/** What each certification's own practice opens, now as links naming it (decision 12). */
async function show(tracks: Subject[], caps: SubjectCapabilityProfile = UNASSIGNED_CAPABILITIES, over: Partial<LearningDomain> = {}) {
  const d = domain({ tracks: tracks.map((t, i) => ({ id: t.id, name: t.name, kind: t.kind, is_archived: false, position: i })), ...over });
  state.prep = {
    provided: true, context: { kind: 'domain', id: d.id }, selected: null, selectedId: null, prepState: 'none',
    preparations: tracks, domains: [d], refresh: vi.fn().mockResolvedValue(undefined),
  };
  render(
    <ThemeProvider theme={theme}>
      <MemoryRouter><DomainHome domain={d} tracks={tracks} capabilities={caps} /></MemoryRouter>
    </ThemeProvider>,
  );
  await waitFor(() => {
    for (const r of screen.getAllByRole('region')) expect(r).toHaveAttribute('aria-busy', 'false');
  });
}

const PSM = () => cert(1, 'Scrum / PSM I', { slug: 'psm-i', question_count: 709, readiness: { state: 'developing', mock_count: 7, recent_scores: [], is_stale: false, domains: [], blockers: [] } });
const DP203 = () => cert(9, 'DP-203', { question_count: 120, readiness: { state: 'ready', mock_count: 2, recent_scores: [], is_stale: false, domains: [], blockers: [] } });
const href = (card: HTMLElement, name: string) => within(card).getByRole('link', { name }).getAttribute('href');

beforeEach(() => resetDomainHomeApi());

describe('a Domain’s Home', () => {
  it('puts a certification’s own practice on its card, each opening as that certification', async () => {
    await show([skill(6, 'ADF'), PSM(), DP203()]);
    const path = screen.getByRole('region', { name: 'Your path' });

    const psm = within(path).getByRole('article', { name: 'Scrum / PSM I' });
    expect(within(psm).getByText('709 questions · 7 mocks sat')).toBeInTheDocument();
    expect(within(psm).getByText('Verdict: NOT READY')).toBeInTheDocument();
    expect(href(psm, 'Question bank, opens Scrum / PSM I')).toBe('/question-bank?prep=1');
    expect(href(psm, 'Mock exam, opens Scrum / PSM I')).toBe('/exam-setup?prep=1');
    // Agile Metrics by the sidebar's own rule for PSM I, never as the Domain's.
    expect(href(psm, 'Agile Metrics, opens Scrum / PSM I')).toBe('/chart-sandbox?prep=1');

    const dp = within(path).getByRole('article', { name: 'DP-203' });
    expect(within(dp).getByText('120 questions · 2 mocks sat')).toBeInTheDocument();
    expect(within(dp).getByText('Verdict: READY')).toBeInTheDocument();
    expect(href(dp, 'Mock exam, opens DP-203')).toBe('/exam-setup?prep=9');
    expect(within(dp).queryByRole('link', { name: /Agile Metrics/ })).toBeNull();

    // A skill's card has no certification practice.
    const adf = within(path).getByRole('article', { name: 'ADF' });
    expect(within(adf).queryByRole('link', { name: /Question bank|Mock exam/ })).toBeNull();
  });

  it('offers no mock for a certification with no questions loaded, only its bank', async () => {
    await show([cert(11, 'New cert', { question_count: 0, has_exam_profile: false })]);
    const card = screen.getByRole('article', { name: 'New cert' });
    expect(within(card).getByText('No questions loaded')).toBeInTheDocument();
    expect(href(card, 'Question bank, opens New cert')).toBe('/question-bank?prep=11');
    expect(within(card).queryByRole('link', { name: /Mock exam/ })).toBeNull();
  });

  it('offers no mock for a certification with questions but no exam profile', async () => {
    await show([cert(12, 'No profile', { has_exam_profile: false })]);
    const card = screen.getByRole('article', { name: 'No profile' });
    expect(href(card, 'Question bank, opens No profile')).toBe('/question-bank?prep=12');
    expect(within(card).queryByRole('link', { name: /Mock exam/ })).toBeNull();
  });

  it('opens the labs its own guides give it, as the Domain’s, only when its lab is available', async () => {
    const pins = { content_packs: [{ pack_id: 'kafka', pack_version: 2, latest_version: 2, title: 'Apache Kafka', chapter_count: 21 }] };
    await show([skill(6, 'Platform')], { ...UNASSIGNED_CAPABILITIES, learningLabStatus: 'AVAILABLE' }, pins);
    expect(within(screen.getByRole('region', { name: 'Study' })).getByRole('link', { name: 'Kafka Lab' }))
      .toHaveAttribute('href', '/lab/kafka');
  });

  it('offers no lab while the Domain’s lab is not available', async () => {
    const pins = { content_packs: [{ pack_id: 'kafka', pack_version: 2, latest_version: 2, title: 'Apache Kafka', chapter_count: 21 }] };
    await show([skill(6, 'Platform')], { ...UNASSIGNED_CAPABILITIES, learningLabStatus: 'INTEGRATION_PENDING' }, pins);
    expect(screen.queryByRole('link', { name: 'Kafka Lab' })).toBeNull();
  });
});
