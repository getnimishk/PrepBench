// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { PreparationProvider, usePreparation } from '../../context/PreparationContext';
import { PrepStateNotice, WhichPreparation } from './PrepStateNotice';
import { CONTEXT_KEY, NAV_DOMAINS, NAV_PREPARATIONS } from '../../test/navFixtures';
import { sectionFor } from './navigation';
import { ROUTES } from '../../services/routeContext';

const mockGetSubjects = vi.fn();
const mockGetDomains = vi.fn();
vi.mock('../../services/api', () => ({
  getSubjects: (...a: unknown[]) => mockGetSubjects(...a),
  getLearningDomains: (...a: unknown[]) => mockGetDomains(...a),
}));

const Loaded: React.FC = () => <span data-testid="loading">{String(usePreparation().loading)}</span>;

const renderAt = async (ui: React.ReactElement, path: string, stored: string | null) => {
  if (stored) localStorage.setItem(CONTEXT_KEY, stored);
  render(
    <MemoryRouter initialEntries={[path]}>
      <PreparationProvider>{ui}<Loaded /></PreparationProvider>
    </MemoryRouter>,
  );
  await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('false'));
};

beforeEach(() => {
  localStorage.clear();
  mockGetSubjects.mockReset().mockResolvedValue(NAV_PREPARATIONS);
  mockGetDomains.mockReset().mockResolvedValue(NAV_DOMAINS);
});

describe('PrepStateNotice (navigation design §5.2)', () => {
  it('asks before opening a preparation in another Domain, and the click changes the header', async () => {
    const user = userEvent.setup();
    await renderAt(<PrepStateNotice />, '/?prep=7', 't:5');
    expect(screen.getByText('This page is for Associate, in Databricks.')).toBeInTheDocument();
    expect(localStorage.getItem(CONTEXT_KEY)).toBe('t:5');
    await user.click(screen.getByRole('button', { name: 'Open it in Databricks' }));
    expect(localStorage.getItem(CONTEXT_KEY)).toBe('d:2');
  });

  it('asks before opening a standalone preparation, in its own words', async () => {
    await renderAt(<PrepStateNotice />, '/?prep=5', 'd:2');
    expect(screen.getByText('This page is for Agentic AI, which stands on its own.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open Agentic AI' })).toBeInTheDocument();
  });

  it('says a preparation no longer exists and offers the header\'s Home', async () => {
    await renderAt(<PrepStateNotice />, '/?prep=999', 'd:2');
    expect(screen.getByText('This preparation no longer exists.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Databricks Home' })).toHaveAttribute('href', '/');
  });

  // Phase 1 minor 7: an archived preparation exists; it is archived, and can be restored.
  it('names an archived preparation as archived, with the way to restore it', async () => {
    const archived = { ...NAV_PREPARATIONS[1], id: 9, name: 'Old Associate', slug: 'prep-9', is_archived: true };
    mockGetSubjects.mockResolvedValue([...NAV_PREPARATIONS, archived]);
    await renderAt(<PrepStateNotice />, '/?prep=9', 'd:2');
    expect(screen.getByText('Old Associate is archived.')).toBeInTheDocument();
    expect(screen.queryByText(/no longer exists/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'My Preparations' })).toHaveAttribute('href', '/preparations');
  });

  it('with nothing chosen, offers to choose where to work, and picks nothing', async () => {
    await renderAt(<PrepStateNotice />, '/?prep=999', null);
    expect(screen.getByRole('link', { name: 'Choose where to work' })).toHaveAttribute('href', '/');
    expect(localStorage.getItem(CONTEXT_KEY)).toBeNull();
  });

  // Final review: with the Domains unread, a preparation in a Domain is not "on its own".
  it('never calls a preparation in a Domain standalone when the Domains could not be read', async () => {
    mockGetDomains.mockRejectedValue({ isAxiosError: true, request: {} });
    await renderAt(<PrepStateNotice />, '/?prep=7', 't:5');
    expect(screen.getByText('This page is for Associate, in another Domain.')).toBeInTheDocument();
    expect(screen.queryByText(/on its own/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open it there' })).toBeInTheDocument();
  });

  it('renders nothing when the address resolved', async () => {
    await renderAt(<PrepStateNotice />, '/?prep=7', 'd:2');
    expect(screen.queryByText(/This page is for/)).not.toBeInTheDocument();
  });
});

describe('WhichPreparation', () => {
  it('lists the Domain\'s preparations that have the page, each linking with its prep', async () => {
    await renderAt(<WhichPreparation navKey="bank" path="/question-bank" />, '/question-bank', 'd:2');
    expect(screen.getByRole('heading', { name: 'Which preparation?' })).toBeInTheDocument();
    const links = screen.getAllByRole('link');
    expect(links.map((l) => l.getAttribute('href'))).toEqual(['/question-bank?prep=7', '/question-bank?prep=8']);
  });

  // Audit M12: the learner's order (the Domain's tracks), not the order the preparations were read in.
  it('lists them in the Domain\'s own order', async () => {
    mockGetDomains.mockResolvedValue(NAV_DOMAINS.map((d) => (d.id === 2 ? { ...d, tracks: [...d.tracks].reverse() } : d)));
    await renderAt(<WhichPreparation navKey="bank" path="/question-bank" />, '/question-bank', 'd:2');
    const links = screen.getAllByRole('link');
    expect(links.map((l) => l.getAttribute('href'))).toEqual(['/question-bank?prep=8', '/question-bank?prep=7']);
  });

  it('says when no preparation in the Domain has the page', async () => {
    mockGetSubjects.mockResolvedValue(NAV_PREPARATIONS.filter((p) => p.kind !== 'certification'));
    await renderAt(<WhichPreparation navKey="bank" path="/question-bank" />, '/question-bank', 'd:2');
    expect(screen.getByText('No preparation in Databricks has this page.')).toBeInTheDocument();
  });

  // Phase 2, Task 8 (Phase 1 minor 6). The minor's premise didn't hold: a session report is under
  // the Rounds entry, so it is filtered by `interview` like every page that can ask. Both are pinned.
  it('Which preparation on a session report lists only members with interview', async () => {
    mockGetSubjects.mockResolvedValue(NAV_PREPARATIONS.map((p) => (p.id === 7 ? { ...p, lab_interview_question_count: 1 } : p)));
    const path = '/interview-practice/sessions/3/report';
    await renderAt(<WhichPreparation navKey={sectionFor(path).key} path={path} />, path, 'd:2');
    expect(screen.getAllByRole('link').map((l) => l.textContent)).toEqual(['Associate']);
  });

  it('every page that can ask "Which preparation?" has a rail entry to filter by', () => {
    const asking = ROUTES.filter((r) => r.need === 'preparation' || r.need === 'unowned');
    expect(asking.length).toBeGreaterThan(5);
    for (const r of asking) expect(sectionFor(r.path.replace(/:\w+/g, '1')).key, r.path).not.toBeNull();
  });
});
