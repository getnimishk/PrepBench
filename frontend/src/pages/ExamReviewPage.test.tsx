// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { ExamReviewPage } from './ExamReviewPage';
import { ExamDetail } from '../types/exam';
import { addUnrecorded, readKeptAnswers, readUnrecorded, storeKeptAnswers } from '../services/examOutbox';

const mockGetExamDetails = vi.fn();
const mockMarkReviewed = vi.fn();
const mockGetSubject = vi.fn();

vi.mock('../services/api', () => ({
  getExamDetails: (...args: any[]) => mockGetExamDetails(...args),
  getSubject: (...args: any[]) => mockGetSubject(...args),
  markAnswerReviewed: (...args: any[]) => mockMarkReviewed(...args),
}));

/** A provider stand-in for the owner tests; null leaves the page outside any provider, as before. */
const prep = vi.hoisted(() => ({ value: null as null | Record<string, unknown> }));
vi.mock('../context/PreparationContext', async (importOriginal) => {
  const real = await importOriginal<typeof import('../context/PreparationContext')>();
  return { ...real, usePreparation: () => prep.value ?? real.usePreparation() };
});
const openPreparation = vi.fn();

/** The subject whose exam profile decides what "passed" means. */
const SUBJECT = {
  id: 1, name: 'Scrum / PSM I', slug: 'psm-i', kind: 'certification' as const,
  pass_mark: 85, exam_question_count: 80, exam_minutes: 60,
  has_exam_profile: true, is_archived: false, display_order: 100, question_count: 500,
  readiness: {
    state: 'almost_there' as const, mock_count: 6, pass_mark: 85,
    recent_scores: [87.5], latest_taken_at: null, is_stale: false, domains: [],
    weakest_domain: null, points_per_mock: null, mocks_to_pass_estimate: null,
    blockers: [], most_improved: null,
  },
};

function makeExamDetail(): ExamDetail {
  const questions = [1, 2, 3].map((n) => ({
    id: n,
    text: `Question ${n} text`,
    question_type: 'single_choice' as const,
    difficulty: 'medium' as const,
    domain: 'Test Domain',
    topic: 'Test Topic',
    certification: 'Test Cert',
    tags: [],
    created_at: '',
    updated_at: '',
    is_reviewed: false,
    explanation: `Explanation for ${n}`,
    options: [
      { id: n * 10 + 1, option_text: 'Option A', is_correct: true },
      { id: n * 10 + 2, option_text: 'Option B', is_correct: false },
    ],
  }));

  return {
    id: 1,
    title: 'AWS SAA Practice Exam',
    seconds_remaining: null,
    time_up: false,
    exam_mode: 'practice',
    session_kind: 'drill',
    status: 'completed',
    total_questions: 3,
    answered_questions: 2,
    correct_count: 1,
    score_percentage: 33,
    passing_percentage: 70,
    is_passed: 'failed',
    time_spent_seconds: 300,
    current_question_index: 0,
    question_ids_order: [1, 2, 3],
    start_time: new Date().toISOString(),
    answers: [
      // Q1: answered correctly
      { id: 1, session_id: 1, question_id: 1, selected_option_ids: [11], is_correct: true, time_spent_seconds: 30, confidence_level: 'high', is_flagged: false, is_bookmarked: false },
      // Q2: answered incorrectly
      { id: 2, session_id: 1, question_id: 2, selected_option_ids: [22], is_correct: false, time_spent_seconds: 45, confidence_level: 'low', is_flagged: false, is_bookmarked: false },
      // Q3: unanswered but flagged
      { id: 3, session_id: 1, question_id: 3, selected_option_ids: [], is_correct: false, time_spent_seconds: 0, confidence_level: 'not_set', is_flagged: true, is_bookmarked: false },
    ],
    questions,
  };
}

function renderPage(sessionId = '1') {
  return render(
    <MemoryRouter initialEntries={[`/exam-review/${sessionId}`]}>
      <Routes>
        <Route path="/exam-review/:sessionId" element={<ExamReviewPage />} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockMarkReviewed.mockResolvedValue({ status: 'ok' });
  mockGetSubject.mockResolvedValue(SUBJECT);
  mockGetExamDetails.mockResolvedValue(makeExamDetail());
  vi.stubGlobal('open', vi.fn());
});

// Phase 2, Task 2: a review is shown only under the preparation that sat it (T, id 1 here).
describe('ExamReviewPage: whose review it is', () => {
  const T = { ...SUBJECT, id: 1, name: 'Scrum / PSM I' };
  const OTHER = { ...SUBJECT, id: 8, name: 'Professional' };
  const mockOf = (owner: number | null) => ({ ...makeExamDetail(), session_kind: 'mock' as const, subject_id: owner });
  const inContext = (selectedId: number | null, context: { kind: 'track' | 'domain'; id: number }) => {
    prep.value = { provided: true, selectedId, context, preparations: [T, OTHER], openPreparation };
  };
  afterEach(() => { prep.value = null; });
  const reviewShown = async () => {
    await waitFor(() => expect(mockGetExamDetails).toHaveBeenCalled());
    return screen.queryByText('Question 1 text') !== null || screen.queryByText(/correct/) !== null;
  };

  it('shows under its own preparation, in a Domain', async () => {
    mockGetExamDetails.mockResolvedValue(mockOf(1));
    inContext(1, { kind: 'domain', id: 2 });
    renderPage();
    expect(await screen.findByText('Question 1 text')).toBeInTheDocument();
  });

  it('with a valid but mismatched prep, names its owner and shows none of it', async () => {
    mockGetExamDetails.mockResolvedValue(mockOf(1));
    inContext(8, { kind: 'domain', id: 2 });
    renderPage();
    expect(await screen.findByText('This mock review belongs to Scrum / PSM I.')).toBeInTheDocument();
    expect(screen.queryByText('Question 1 text')).not.toBeInTheDocument();
    expect(screen.queryByText(/1 of 3 correct/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Open it there' }));
    expect(openPreparation).toHaveBeenCalledWith(1, '/exam-review/1');
  });

  it('with no prep in a Domain, names its owner', async () => {
    mockGetExamDetails.mockResolvedValue(mockOf(1));
    inContext(null, { kind: 'domain', id: 2 });
    renderPage();
    expect(await screen.findByText('This mock review belongs to Scrum / PSM I.')).toBeInTheDocument();
    expect(screen.queryByText('Question 1 text')).not.toBeInTheDocument();
  });

  it('shows under its own standalone preparation, and not under another', async () => {
    mockGetExamDetails.mockResolvedValue(mockOf(1));
    inContext(1, { kind: 'track', id: 1 });
    const own = renderPage();
    expect(await screen.findByText('Question 1 text')).toBeInTheDocument();
    own.unmount();
    inContext(8, { kind: 'track', id: 8 });
    renderPage();
    expect(await screen.findByText('This mock review belongs to Scrum / PSM I.')).toBeInTheDocument();
    expect(screen.queryByText('Question 1 text')).not.toBeInTheDocument();
  });

  it('a sitting of no preparation shows, and says so', async () => {
    mockGetExamDetails.mockResolvedValue(mockOf(null));
    inContext(8, { kind: 'domain', id: 2 });
    renderPage();
    expect(await screen.findByText('This mock review belongs to no preparation.')).toBeInTheDocument();
    expect(screen.getByText('Question 1 text')).toBeInTheDocument();
  });

  // Checkpoint 1, Important 1: a review that isn't shown records nothing -- reading is the review.
  it('a hidden review marks nothing as reviewed', async () => {
    const detail = mockOf(1);
    detail.answers[0] = { ...detail.answers[0], selected_option_ids: [12], is_correct: false };
    mockGetExamDetails.mockResolvedValue(detail);
    inContext(8, { kind: 'domain', id: 2 });
    renderPage();
    expect(await screen.findByText('This mock review belongs to Scrum / PSM I.')).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 50));
    expect(mockMarkReviewed).not.toHaveBeenCalled();
  });

  it("an owner that can't be read is said, with a retry, and the review isn't shown", async () => {
    mockGetExamDetails.mockResolvedValue(mockOf(1));
    mockGetSubject.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(T);
    inContext(1, { kind: 'domain', id: 2 });
    renderPage();
    expect(await screen.findByText('Whose mock review this is could not be read.')).toBeInTheDocument();
    expect(screen.queryByText('Question 1 text')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Question 1 text')).toBeInTheDocument();
  });

  it("moving to another sitting never shows it under the last one's preparation", async () => {
    mockGetExamDetails.mockImplementation(async (id: number) => ({ ...mockOf(id === 1 ? 1 : 8), id }));
    let answerOwner: (s: unknown) => void = () => {};
    mockGetSubject.mockImplementation(async (id: number) => (id === 1 ? T : new Promise((r) => { answerOwner = r; })));
    inContext(1, { kind: 'domain', id: 2 });
    const Go = () => { const nav = useNavigate(); return <button onClick={() => nav('/exam-review/2')}>next sitting</button>; };
    render(
      <MemoryRouter initialEntries={['/exam-review/1']}>
        <Routes><Route path="/exam-review/:sessionId" element={<><ExamReviewPage /><Go /></>} /></Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText('Question 1 text')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'next sitting' }));
    await waitFor(() => expect(mockGetExamDetails).toHaveBeenCalledWith(2));
    expect(screen.queryByText('Question 1 text')).not.toBeInTheDocument();
    answerOwner(OTHER);
    expect(await screen.findByText('This mock review belongs to Professional.')).toBeInTheDocument();
  });

  // Phase 2 minor P2-10: only the latest sitting's reads apply.
  const twoSittings = () => {
    const Go = () => { const nav = useNavigate(); return <button onClick={() => nav('/exam-review/2')}>next sitting</button>; };
    render(
      <MemoryRouter initialEntries={['/exam-review/1']}>
        <Routes><Route path="/exam-review/:sessionId" element={<><ExamReviewPage /><Go /></>} /></Routes>
      </MemoryRouter>,
    );
  };

  it("a sitting's late answer never replaces the next sitting's", async () => {
    let answerFirst: (d: unknown) => void = () => {};
    mockGetExamDetails.mockImplementation((id: number) => (id === 1
      ? new Promise((r) => { answerFirst = r; })
      : Promise.resolve({ ...mockOf(1), id: 2, title: 'Second sitting', questions: makeExamDetail().questions.map((q) => ({ ...q, text: `Second ${q.text}` })) })));
    inContext(1, { kind: 'domain', id: 2 });
    twoSittings();
    await userEvent.click(screen.getByRole('button', { name: 'next sitting' }));
    expect(await screen.findByText('Second Question 1 text')).toBeInTheDocument();
    answerFirst({ ...mockOf(1), id: 1 });
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByText('Second Question 1 text')).toBeInTheDocument();
    expect(screen.queryByText('Question 1 text')).toBeNull();
  });

  it("the last sitting's owner failing late doesn't make the next one unreadable", async () => {
    mockGetExamDetails.mockImplementation(async (id: number) => ({ ...mockOf(id === 1 ? 8 : 1), id }));
    let failFirst: (e: unknown) => void = () => {};
    let answerSecond: (s: unknown) => void = () => {};
    mockGetSubject.mockImplementation((id: number) => (id === 8
      ? new Promise((_, rej) => { failFirst = rej; })
      : new Promise((r) => { answerSecond = r; })));
    inContext(1, { kind: 'domain', id: 2 });
    twoSittings();
    await waitFor(() => expect(mockGetSubject).toHaveBeenCalledWith(8));
    await userEvent.click(screen.getByRole('button', { name: 'next sitting' }));
    await waitFor(() => expect(mockGetSubject).toHaveBeenCalledWith(1));
    failFirst(new Error('offline'));
    await new Promise((r) => setTimeout(r, 20));
    // Still checking the second sitting's owner: never "could not be read" from the first's failure.
    expect(screen.queryByText(/could not be read/)).toBeNull();
    answerSecond(T);
    expect(await screen.findByText('Question 1 text')).toBeInTheDocument();
  });

  // Already true (the loading state unmounts the review between sittings); pinned so a change keeps it.
  it('a new sitting opens at its first question, not the last one\'s position', async () => {
    mockGetExamDetails.mockImplementation(async (id: number) => ({ ...mockOf(1), id }));
    inContext(1, { kind: 'domain', id: 2 });
    twoSittings();
    expect(await screen.findByText('Question 1 text')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^Next/ }));
    expect(await screen.findByText('Question 2 text')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'next sitting' }));
    await waitFor(() => expect(mockGetExamDetails).toHaveBeenCalledWith(2));
    expect(await screen.findByText('Question 1 text')).toBeInTheDocument();
  });

  it("an archived preparation's sitting isn't shown", async () => {
    mockGetExamDetails.mockResolvedValue(mockOf(9));
    mockGetSubject.mockResolvedValue({ ...SUBJECT, id: 9, name: 'Old', is_archived: true });
    inContext(8, { kind: 'domain', id: 2 });
    renderPage();
    expect(await screen.findByText('This mock review belongs to Old, which is archived.')).toBeInTheDocument();
    expect(await reviewShown()).toBe(false);
  });
});

describe('ExamReviewPage', () => {
  it('shows an error and skips fetching for an invalid session id', () => {
    renderPage('not-a-number');
    expect(screen.getByText(/Invalid Exam Session ID/i)).toBeInTheDocument();
    expect(mockGetExamDetails).not.toHaveBeenCalled();
  });

  it('passes no verdict on a drill', async () => {
    // A drill is targeted practice, not a measurement. Scoring it against a
    // pass mark is the category error the whole mock/drill split exists to
    // prevent -- and it used to paint the page red for failing one.
    renderPage();

    expect(await screen.findByRole('heading', { level: 1, name: '33% this session' })).toBeInTheDocument();
    expect(screen.getByText(/not scored against a pass mark/i)).toBeInTheDocument();
    expect(screen.getByText(/does not move your readiness/i)).toBeInTheDocument();
    expect(screen.getByText(/1 of 3 correct/)).toBeInTheDocument();
    expect(screen.queryByText(/Keep Practicing/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/pass mark$/)).not.toBeInTheDocument();
    // A drill does not move readiness, so the page must not report a verdict.
    expect(screen.queryByText('Where this leaves you')).not.toBeInTheDocument();
  });

  it('judges a mock against the exam profile, not the threshold stored on it', async () => {
    // Session 12 in the working database scored 87.5% and carried
    // passing_percentage 95.0 -- the app's default the day it was sat, never
    // the PSM I pass mark. Home counted it as clearing 85%; this page called
    // it a failure. Two pages, one paper, opposite verdicts.
    mockGetExamDetails.mockResolvedValue({
      ...makeExamDetail(),
      session_kind: 'mock',
      subject_id: 1,
      score_percentage: 87.5,
      passing_percentage: 95,
      is_passed: 'failed',
    });
    renderPage();

    expect(await screen.findByText('88%')).toBeInTheDocument();
    expect(screen.getByText(/above the 85% pass mark/)).toBeInTheDocument();
    // The stored threshold is shown rather than quietly dropped.
    expect(screen.getByText(/Sat with a 95% threshold set at the time/)).toBeInTheDocument();
  });

  /**
   * A result screen that only reports is a dead end.
   *
   * Four KPI tiles said 93%, 85%, 74/80 and 49 min and nothing said what the
   * paper had done to the verdict, so a learner finishing a mock had to go to
   * Home to find out whether anything had moved -- and Home explained it in
   * words this page had never used.
   */
  it('says what the paper did to the verdict, in the words Home uses', async () => {
    mockGetSubject.mockResolvedValue({
      ...SUBJECT,
      readiness: {
        ...SUBJECT.readiness,
        state: 'almost_there' as const,
        blockers: [{ kind: 'below_pass' as const, value: 83, target: 85, count: 1 }],
      },
    });
    mockGetExamDetails.mockResolvedValue({
      ...makeExamDetail(), session_kind: 'mock', subject_id: 1,
      score_percentage: 87.5, passing_percentage: 85,
    });
    renderPage();

    expect(await screen.findByText('Where this leaves you')).toBeInTheDocument();
    expect(screen.getByText('Almost there')).toBeInTheDocument();
    expect(
      screen.getByText(/One of your last three mocks came in at 83%, under the 85% pass mark/)
    ).toBeInTheDocument();
  });

  // One dominant action. "Home" and "Excel report" were outlined buttons of
  // the same size as the one thing that changes the next score.
  it('keeps reading the misses as the only weighted action', async () => {
    mockGetExamDetails.mockResolvedValue({
      ...makeExamDetail(), session_kind: 'mock', subject_id: 1, score_percentage: 66,
    });
    renderPage();

    const read = await screen.findByRole('button', { name: /Read the \d+ you got wrong/ });
    expect(read.className).toMatch(/MuiButton-contained/);
    // The only filled control on the page; the reports are text links.
    expect(document.querySelectorAll('.MuiButton-contained')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Practise again' }).className).toMatch(/MuiButton-outlined/);
    for (const label of ['PDF report', 'Excel report']) {
      expect(screen.getByRole('button', { name: label }).className).toMatch(/MuiButton-text/);
    }
  });

  it('filters the question list down to only incorrect answers', async () => {
    const user = userEvent.setup();
    renderPage();
    await waitFor(() => expect(screen.getByText('Question 1 text')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: /^Incorrect$/i }));

    // Q2 (wrong) and Q3 (unanswered) both count as "not correct" -- only those
    // two remain, and the currently-focused question resets to the first of them.
    expect(screen.getByText('Questions (2)')).toBeInTheDocument();
    expect(screen.getByText('Question 2 text')).toBeInTheDocument();
  });

  it('navigates between questions using the Next/Previous footer buttons', async () => {
    const user = userEvent.setup();
    renderPage();
    await waitFor(() => expect(screen.getByText('Question 1 text')).toBeInTheDocument());

    expect(screen.getByRole('button', { name: /previous/i })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: /^next$/i }));
    await waitFor(() => expect(screen.getByText('Question 2 text')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /previous/i })).not.toBeDisabled();

    await user.click(screen.getByRole('button', { name: /^next$/i }));
    await waitFor(() => expect(screen.getByText('Question 3 text')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /^next$/i })).toBeDisabled();
  });

  it('jumps directly to a question via the palette and shows its flagged marker', async () => {
    const user = userEvent.setup();
    renderPage();
    await waitFor(() => expect(screen.getByText('Question 1 text')).toBeInTheDocument());

    await user.click(screen.getByText('3'));
    await waitFor(() => expect(screen.getByText('Question 3 text')).toBeInTheDocument());
    // "Flagged" also labels the filter toggle button, so the flagged chip on
    // the question header is the *second* match, not the only one.
    expect(screen.getAllByText('Flagged').length).toBeGreaterThanOrEqual(2);
  });

  it('opens PDF and Excel exports for this session in a new tab', async () => {
    const user = userEvent.setup();
    renderPage();
    await waitFor(() => expect(screen.getByText('Question 1 text')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: /pdf report/i }));
    expect(window.open).toHaveBeenCalledWith('/api/v1/export/pdf/1', '_blank', 'noopener,noreferrer');

    await user.click(screen.getByRole('button', { name: /excel report/i }));
    expect(window.open).toHaveBeenCalledWith('/api/v1/export/excel/1', '_blank', 'noopener,noreferrer');
  });

  it('shows a retry-able error state on fetch failure', async () => {
    const user = userEvent.setup();
    mockGetExamDetails.mockRejectedValue(new Error('network error'));
    renderPage();

    await waitFor(() => expect(screen.getByText(/Could not load this review\..*Nothing was changed\./i)).toBeInTheDocument());

    mockGetExamDetails.mockResolvedValue(makeExamDetail());
    await user.click(screen.getByRole('button', { name: /retry/i }));

    await waitFor(() => expect(screen.getByText('Question 1 text')).toBeInTheDocument());
  });

  it('records a wrong answer as reviewed when it is put on screen', async () => {
    // The count on Home used to have no way down: the endpoint existed, the
    // column existed, and nothing in the browser ever called it. Reading the
    // explanation IS the review -- asking for a confirming click would be the
    // bookkeeping that produced the backlog in the first place.
    const user = userEvent.setup();
    renderPage();
    await waitFor(() => expect(screen.getByText('Question 1 text')).toBeInTheDocument());

    // Question 1 was answered correctly, so nothing is marked yet -- there is
    // no explanation to be behind on for an answer that was right.
    expect(mockMarkReviewed).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /^Incorrect$/i }));

    // Question 2 is the first wrong answer, and it is now on screen.
    await waitFor(() => expect(mockMarkReviewed).toHaveBeenCalledWith(1, 2));
  });
});

// An answer picked in time that the server never recorded: the score is right without it, and it must not vanish.
describe('ExamReviewPage: answers not in the score', () => {
  const pick = (question_id: number, ids: number[]) => ({
    question_id, selected_option_ids: ids, time_spent_seconds: 1, confidence_level: 'not_set' as const,
    is_flagged: false, is_bookmarked: false, current_question_index: 0,
  });
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('lists what stayed on this device, and forgets it only when told to', async () => {
    addUnrecorded(1, pick(3, [32]));
    addUnrecorded(1, pick(1, [11])); // the server has this one
    renderPage();
    const list = await screen.findByRole('region', { name: 'Answers not in the score' });
    expect(list).toHaveTextContent("1 answer picked on this device isn't in the score");
    expect(list).toHaveTextContent('Question 3: Option B');
    expect(list).not.toHaveTextContent('Question 1:');
    expect(readUnrecorded(1)).toHaveLength(2);

    // They may be the only copy, so it asks first.
    await userEvent.click(screen.getByRole('button', { name: 'Remove from this device' }));
    const ask = await screen.findByRole('dialog', { name: 'Remove 1 answer from this device?' });
    expect(ask).toHaveTextContent('no other copy');
    await userEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(readUnrecorded(1)).toHaveLength(2);

    await userEvent.click(screen.getByRole('button', { name: 'Remove from this device' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(readUnrecorded(1)).toEqual([]);
    expect(screen.queryByText(/Question 3: Option B/)).toBeNull();
    // The button is gone, so focus goes to what happened instead of the page.
    await waitFor(() => expect(screen.getByText('Removed from this device.')).toHaveFocus());
  });

  it('lists an answer that was still waiting to be sent when the paper was submitted elsewhere', async () => {
    storeKeptAnswers(1, [pick(3, [32])]);
    renderPage();
    expect(await screen.findByRole('region', { name: 'Answers not in the score' })).toHaveTextContent('Question 3: Option B');
    await userEvent.click(screen.getByRole('button', { name: 'Remove from this device' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    expect(readKeptAnswers(1)).toEqual([]);
  });

  it('says nothing when every answer was recorded', async () => {
    renderPage();
    expect(await screen.findByText('Question 1 text')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Answers not in the score' })).toBeNull();
  });
});
