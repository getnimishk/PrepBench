// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { SubjectPage } from './SubjectPage';
import type { Readiness, ReadinessRules, Subject } from '../types/subject';

const mockGetSubject = vi.fn();
const mockGetSubjectCoverage = vi.fn();

vi.mock('../services/api', () => ({
  getSubject: (...args: unknown[]) => mockGetSubject(...args),
  getSubjectCoverage: (...args: unknown[]) => mockGetSubjectCoverage(...args),
  // The overview's facts: none, so the page renders without them.
  getScopedRoadmaps: () => Promise.resolve([]),
  getReviewCounts: () => Promise.resolve(null),
  getQuestionBankSummary: () => Promise.resolve(null),
}));

// The readiness and next-action blocks have their own data and their own
// tests; what is under test here is the page's own loading.
vi.mock('../components/preparation/PreparationOverview', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../components/preparation/PreparationOverview')>()),
  ReadinessBlock: () => <div>Readiness</div>,
  RecommendedBlock: () => <div>Next action</div>,
}));

const RULES: ReadinessRules = {
  min_mocks_for_ready: 3, consecutive_mocks_at_pass: 3, domain_floor_pct: 80,
  recency_days: 14, plateau_min_mocks: 4, plateau_max_spread: 3, min_questions_per_domain: 10,
};

function readiness(over: Partial<Readiness> = {}): Readiness {
  return {
    state: 'needs_evaluation', mock_count: 0, pass_mark: 85, recent_scores: [],
    latest_taken_at: null, is_stale: false, domains: [], weakest_domain: null,
    points_per_mock: null, mocks_to_pass_estimate: null, blockers: [], most_improved: null, rules: RULES,
    ...over,
  };
}

function subject(id: number, name: string): Subject {
  return {
    id, name, slug: name.toLowerCase().replace(/\s+/g, '-'), kind: 'certification', pass_mark: 85,
    exam_question_count: 80, exam_minutes: 60, is_archived: false, display_order: id,
    has_exam_profile: true, question_count: 10, readiness: readiness(),
  };
}

/** A provider stand-in for the owner tests; null leaves the page outside any provider, as before. */
const prep = vi.hoisted(() => ({ value: null as null | Record<string, unknown> }));
vi.mock('../context/PreparationContext', async (importOriginal) => {
  const real = await importOriginal<typeof import('../context/PreparationContext')>();
  return { ...real, usePreparation: () => prep.value ?? real.usePreparation() };
});
const openPreparation = vi.fn();

/** A link inside the page's router, so a test can move between preparations the way the app does. */
const GoTo: React.FC<{ to: string }> = ({ to }) => {
  const navigate = useNavigate();
  return <button onClick={() => navigate(to)}>go {to}</button>;
};

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/subjects/:subjectId" element={<><SubjectPage /><GoTo to="/subjects/2" /></>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockGetSubjectCoverage.mockResolvedValue([]);
});

// Phase 2, Task 2: /subjects/:id with no prep under a Domain header names the preparation, never
// showing it under the Domain.
describe('SubjectPage: under a Domain with none open', () => {
  afterEach(() => { prep.value = null; });
  it('names the preparation and opens it there', async () => {
    const T = subject(7, 'Associate');
    mockGetSubject.mockResolvedValue(T);
    prep.value = { provided: true, selectedId: null, context: { kind: 'domain', id: 2 }, preparations: [T], openPreparation };
    renderAt('/subjects/7');
    expect(await screen.findByText('This overview belongs to Associate.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Associate', level: 1 })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Open it there' }));
    expect(openPreparation).toHaveBeenCalledWith(7, '/subjects/7');
  });
});

// Phase 2, Task 4: every link on a preparation's overview names that preparation (or, under its own
// standalone header, nothing), so the sidebar and the pages after it are its own.
describe('SubjectPage: its links', () => {
  afterEach(() => { prep.value = null; });
  const T = () => subject(7, 'Associate');
  const hrefs = async () => {
    await screen.findByRole('heading', { name: 'Associate', level: 1 });
    return screen.getAllByRole('link').map((a) => a.getAttribute('href') ?? '').filter((h) => h.startsWith('/'));
  };
  const buttonsNavigateTo = () => screen.getAllByRole('button', { name: /^Open$|—/ });

  it('inside a Domain with it open, each names it', async () => {
    mockGetSubject.mockResolvedValue(T());
    mockGetSubjectCoverage.mockResolvedValue([{ key: 'mock', label: 'Full mock', detail: '1 sat', available: true, completed: 1 }]);
    prep.value = { provided: true, selectedId: 7, context: { kind: 'domain', id: 2 }, preparations: [T()], openPreparation };
    renderAt('/subjects/7?prep=7');
    const links = await hrefs();
    expect(links.length).toBeGreaterThan(2);
    expect(links.filter((h) => new URL(h, 'http://x').searchParams.get('prep') !== '7')).toEqual([]);
    expect(buttonsNavigateTo().length).toBeGreaterThan(0);
  });

  it('under its own standalone header, none carries prep', async () => {
    mockGetSubject.mockResolvedValue(T());
    prep.value = { provided: true, selectedId: 7, context: { kind: 'track', id: 7 }, preparations: [T()], openPreparation };
    renderAt('/subjects/7');
    expect((await hrefs()).filter((h) => h.includes('prep='))).toEqual([]);
  });
});

describe('SubjectPage', () => {
  it('shows the preparation its address names', async () => {
    mockGetSubject.mockResolvedValue(subject(1, 'PSM I'));
    renderAt('/subjects/1');
    expect(await screen.findByRole('heading', { level: 1, name: 'PSM I' })).toBeInTheDocument();
    expect(mockGetSubject).toHaveBeenCalledWith(1);
  });

  it('says so, with a retry, when the preparation cannot be loaded', async () => {
    mockGetSubject.mockRejectedValueOnce(new Error('network down')).mockResolvedValue(subject(1, 'PSM I'));
    renderAt('/subjects/1');
    const retry = await screen.findByRole('button', { name: 'Retry' });
    expect(screen.getByText(/Could not load this preparation/)).toBeInTheDocument();
    act(() => retry.click());
    expect(await screen.findByRole('heading', { level: 1, name: 'PSM I' })).toBeInTheDocument();
  });

  // Phase 2 plan item (P2-6): a preparation deleted since the link was made is said plainly; Retry can't bring it back.
  it('says a preparation that no longer exists is gone, with a way back and no Retry', async () => {
    mockGetSubject.mockRejectedValue({ response: { status: 404, data: { detail: 'Subject 99 not found' } } });
    renderAt('/subjects/99');
    expect(await screen.findByText('This preparation no longer exists.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'My Preparations' })).toHaveAttribute('href', '/preparations');
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('keeps the new preparation when the previous one\'s answer arrives after it', async () => {
    // Opened on preparation 1, whose answer is held back; moved on to
    // preparation 2, whose answer comes straight away. When preparation 1's
    // answer finally lands it must not replace preparation 2 on its page.
    let answerFirst!: (value: Subject) => void;
    mockGetSubject.mockImplementation((id: number) => (id === 1
      ? new Promise<Subject>((resolve) => { answerFirst = resolve; })
      : Promise.resolve(subject(2, 'Azure Data Engineer'))));
    renderAt('/subjects/1');

    act(() => screen.getByRole('button', { name: 'go /subjects/2' }).click());
    expect(await screen.findByRole('heading', { level: 1, name: 'Azure Data Engineer' })).toBeInTheDocument();

    await act(async () => { answerFirst(subject(1, 'PSM I')); });
    await waitFor(() => expect(mockGetSubject).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('heading', { level: 1, name: 'PSM I' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Azure Data Engineer' })).toBeInTheDocument();
  });
});
