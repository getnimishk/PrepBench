// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { ExamRunnerPage } from './ExamRunnerPage';
import { ExamDetail } from '../types/exam';
import { connection } from '../services/connection';
import {
  addUnrecorded, clearAllExamCopies, readKeptAnswers, readUnrecorded, storeKeptAnswers,
} from '../services/examOutbox';
import { withActive } from '../test/activeContext';

// QuestionView's internal MUI radio/checkbox rendering isn't what these tests
// are targeting -- the bugs being guarded against live in ExamRunnerPage's own
// state derivation (paletteAnswers, the finish-confirm flow), not in how an
// option gets visually selected. A minimal fake keeps the tests focused and
// avoids fragile deep-DOM interaction with MUI form controls.
vi.mock('../components/exam/QuestionView', () => ({
  QuestionView: ({ question, onSelectOption, selectedOptionIds }: any) => (
    <div>
      <div>Question: {question.text}</div>
      <div>{`On screen: ${selectedOptionIds.join()}`}</div>
      {question.options.map((opt: any) => (
        <button key={opt.id} onClick={() => onSelectOption([opt.id])}>
          Select {opt.option_text}
        </button>
      ))}
    </div>
  ),
}));

vi.mock('../components/exam/ExplanationDrawer', () => ({
  ExplanationDrawer: () => <div>Explanation</div>,
}));

// Off by default: these tests are not about the countdown. The time-up guard's tests turn it
// on, so the on-screen countdown reaches zero at the paper's real deadline.
const timer = vi.hoisted(() => ({ fires: false }));
vi.mock('../components/exam/ExamTimer', async () => {
  const { useEffect, useRef } = await import('react');
  return {
    ExamTimer: ({ startTime, timeAllowedSeconds, onTimeUp }: any) => {
      // Once, as the real one: whatever it finds the page doing, it doesn't call again.
      const call = useRef(onTimeUp);
      useEffect(() => { call.current = onTimeUp; }, [onTimeUp]);
      useEffect(() => {
        if (!timer.fires || !timeAllowedSeconds) return undefined;
        const left = Date.parse(startTime) + timeAllowedSeconds * 1000 - Date.now();
        const t = setTimeout(() => call.current(), Math.max(0, left));
        return () => clearTimeout(t);
      }, [startTime, timeAllowedSeconds]);
      return <div>Timer</div>;
    },
  };
});

// No provider unless a test gives one: links are as written (usePrepLink outside a provider).
const prep = vi.hoisted(() => ({ value: { provided: false } as Record<string, unknown> }));
vi.mock('../context/PreparationContext', () => ({ usePreparation: () => prep.value }));

const mockGetExamDetails = vi.fn();
const mockSaveExamAnswer = vi.fn();
const mockFinishExam = vi.fn();

vi.mock('../services/api', () => ({
  getExamDetails: (...args: any[]) => mockGetExamDetails(...args),
  saveExamAnswer: (...args: any[]) => mockSaveExamAnswer(...args),
  finishExam: (...args: any[]) => mockFinishExam(...args),
  // The runner reads Settings for the five-minute audio alert. A failed read
  // is deliberately not fatal, so the default here is the failure path.
  getSettings: () => Promise.resolve({ timer_sound_enabled: false }),
}));

function makeExamDetail(): ExamDetail {
  const questions = [1, 2].map((n) => ({
    id: n,
    text: `Question ${n}`,
    question_type: 'single_choice' as const,
    difficulty: 'medium' as const,
    domain: 'Test Domain',
    topic: 'Test Topic',
    certification: 'Test Cert',
    tags: [],
    created_at: '',
    updated_at: '',
    is_reviewed: false,
    options: [
      { id: n * 10 + 1, option_text: 'Option A', is_correct: true },
      { id: n * 10 + 2, option_text: 'Option B', is_correct: false },
    ],
  }));

  return {
    id: 1,
    title: 'Test Exam',
    seconds_remaining: null,
    time_up: false,
    exam_mode: 'practice',
    session_kind: 'drill',
    status: 'in_progress',
    total_questions: 2,
    answered_questions: 0,
    correct_count: 0,
    passing_percentage: 70,
    time_spent_seconds: 0,
    current_question_index: 0,
    question_ids_order: [1, 2],
    start_time: new Date().toISOString(),
    answers: [], // Nothing answered yet at load time -- both bugs this session
                 // hinged on stale data derived from this snapshot.
    questions,
  };
}

function renderExamRunner() {
  return render(
    <MemoryRouter initialEntries={['/exam/1']}>
      <Routes>
        <Route path="/exam/:sessionId" element={<ExamRunnerPage />} />
      </Routes>
    </MemoryRouter>
  );
}

/** A mock: timed, and finished from the head at any question. */
const timedPaper = () => ({ ...makeExamDetail(), exam_mode: 'timed' as const, session_kind: 'mock' as const });

/** The palette is folded away behind "Questions", as in the prototype. */
const openPalette = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('button', { name: 'Questions' }));
};

beforeEach(() => {
  vi.clearAllMocks();
  clearAllExamCopies();
  mockGetExamDetails.mockResolvedValue(makeExamDetail());
  mockSaveExamAnswer.mockResolvedValue({});
  mockFinishExam.mockResolvedValue({});
});

describe('ExamRunnerPage question palette', () => {
  it('marks a question answered in the palette immediately after selecting an option, even though it was unanswered in the initial snapshot', async () => {
    // Regression test: paletteAnswers used to be derived by mapping over
    // examDetail.answers (the snapshot from initial load), so a question
    // answered for the first time during the session -- never present in
    // that snapshot -- never showed up as "answered" in the navigator.
    const user = userEvent.setup();
    renderExamRunner();

    await waitFor(() => expect(screen.getByText('Question: Question 1')).toBeInTheDocument());
    await openPalette(user);

    // Palette button for question 1 should start unanswered.
    expect(screen.getByRole('button', { name: /Question 1, unanswered/i })).toBeInTheDocument();

    await user.click(screen.getByText('Select Option A'));

    // Navigating saves at once (a pick is also autosaved shortly after, which
    // has its own test below). Navigate to question 2 to trigger it.
    await user.click(screen.getByRole('button', { name: /Question 2,/i }));

    await waitFor(() => {
      expect(mockSaveExamAnswer).toHaveBeenCalledWith(
        1,
        expect.objectContaining({ question_id: 1, selected_option_ids: [11] })
      );
    });

    // The palette must now report question 1 as answered.
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Question 1, answered/i })).toBeInTheDocument();
    });
  });
});

describe('ExamRunnerPage finish confirmation', () => {
  it('persists the current answer before showing the finish-confirm dialog, so the unanswered count is accurate', async () => {
    // Regression test: clicking "Submit & Finish" on the last question used to
    // call setConfirmFinish(true) directly without persisting the
    // just-selected answer first, so the confirmation dialog's "answered"
    // count was stale by one and incorrectly warned about an unanswered
    // question that had, in fact, just been answered.
    const user = userEvent.setup();
    mockGetExamDetails.mockResolvedValue(timedPaper());
    renderExamRunner();

    await waitFor(() => expect(screen.getByText('Question: Question 1')).toBeInTheDocument());
    await openPalette(user);

    // Move to the last question without answering the first (navigation
    // itself persists an empty answer for Q1, which is correct/expected).
    await user.click(screen.getByRole('button', { name: /Question 2,/i }));
    await waitFor(() => expect(screen.getByText('Question: Question 2')).toBeInTheDocument());

    await user.click(screen.getByText('Select Option A'));

    await user.click(screen.getByRole('button', { name: 'Finish' }));

    await waitFor(() => {
      expect(screen.getByText(/submit this paper/i)).toBeInTheDocument();
    });

    // The just-answered last question must be reflected in the dialog's count
    // -- only question 1 (genuinely skipped) should be unanswered.
    expect(screen.getByText(/you have answered 1 of 2 questions/i)).toBeInTheDocument();
    expect(screen.getByText(/1 unanswered/i)).toBeInTheDocument();

    // And crucially: saveExamAnswer must have been called for question 2's
    // real selection *before* the dialog appeared, not just as a side effect
    // of confirming.
    expect(mockSaveExamAnswer).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ question_id: 2, selected_option_ids: [21] })
    );
  });
});

describe('ExamRunnerPage unsaved-work guard', () => {
  // Dispatch a fresh beforeunload and report whether the guard cancelled it.
  //
  // Fresh every time on purpose: a cancelled event stays cancelled, so reusing
  // one across polls would make the second attempt pass without the guard
  // doing anything.
  const guardCancels = () => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };

  // The guard arms on examDetail.status, which loads separately from the
  // question text -- so waiting for the question proves the page rendered, not
  // that the listener is attached. Asserting straight after that wait is a
  // race, and it lost on a busy CI runner.
  const expectGuardArmed = () => waitFor(() => expect(guardCancels()).toBe(true));

  it('warns before the tab is closed mid-exam', async () => {
    // Answers persist on navigation, so only the question currently on screen
    // is unsaved -- and there is no way to recover it once the tab is gone.
    renderExamRunner();
    await waitFor(() => expect(screen.getByText('Question: Question 1')).toBeInTheDocument());

    await expectGuardArmed();
  });

  it('stops warning once the exam has been submitted', async () => {
    const user = userEvent.setup();
    mockGetExamDetails.mockResolvedValue(timedPaper());
    renderExamRunner();
    await waitFor(() => expect(screen.getByText('Question: Question 1')).toBeInTheDocument());

    // Establish that it warns BEFORE submitting. Without this the test passes
    // on a page whose guard never armed at all -- "stops warning" is only
    // meaningful once there is a warning to stop.
    await expectGuardArmed();

    await openPalette(user);
    await user.click(screen.getByRole('button', { name: /Question 2,/i }));
    await user.click(screen.getByText('Select Option A'));
    await user.click(screen.getByRole('button', { name: 'Finish' }));
    await waitFor(() => expect(screen.getByText(/submit this paper/i)).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /yes, submit/i }));

    await waitFor(() => expect(mockFinishExam).toHaveBeenCalled());

    // Leaving after submitting is the expected outcome, not lost work.
    await waitFor(() => expect(guardCancels()).toBe(false));
  });
});

describe('ExamRunnerPage resume and autosave', () => {
  it('resumes at the question the learner was on, not question one', async () => {
    mockGetExamDetails.mockResolvedValue({ ...makeExamDetail(), current_question_index: 1 });
    renderExamRunner();

    expect(await screen.findByText('Question: Question 2')).toBeInTheDocument();
  });

  it('saves a picked option without waiting for navigation, with the position', async () => {
    const user = userEvent.setup();
    renderExamRunner();
    await screen.findByText('Question: Question 1');

    await user.click(screen.getByText('Select Option B'));

    await waitFor(() => expect(mockSaveExamAnswer).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ question_id: 1, selected_option_ids: [12], current_question_index: 0 }),
    ), { timeout: 2000 });
  });

  it('records where navigation is going, so a reload lands there', async () => {
    const user = userEvent.setup();
    renderExamRunner();
    await screen.findByText('Question: Question 1');

    await openPalette(user);
    await user.click(screen.getByRole('button', { name: /Question 2,/i }));

    await waitFor(() => expect(mockSaveExamAnswer).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ question_id: 1, current_question_index: 1 }),
    ));
  });

  it('submits the paper when a save is refused because the time has run out', async () => {
    const user = userEvent.setup();
    mockGetExamDetails.mockResolvedValue({
      ...makeExamDetail(),
      exam_mode: 'timed',
      session_kind: 'mock',
      time_allowed_seconds: 60,
      start_time: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
    });
    mockSaveExamAnswer.mockRejectedValue(new Error('Time is up'));
    renderExamRunner();
    await screen.findByText('Question: Question 1');

    await openPalette(user);
    await user.click(screen.getByRole('button', { name: /Question 2,/i }));

    await waitFor(() => expect(mockFinishExam).toHaveBeenCalledWith(1));
    expect(await screen.findByText(/Time is Up/i)).toBeInTheDocument();
  });

  it('names flagged questions before submitting', async () => {
    const user = userEvent.setup();
    renderExamRunner();
    await screen.findByText('Question: Question 1');

    await user.click(screen.getByRole('button', { name: 'Flag' }));
    expect(screen.getByRole('button', { name: 'Flagged' })).toHaveAttribute('aria-pressed', 'true');
    await openPalette(user);
    await user.click(screen.getByRole('button', { name: /Question 2,/i }));
    await user.click(await screen.findByRole('button', { name: 'Finish' }));

    expect(await screen.findByText(/1 flagged for another look/)).toBeInTheDocument();
  });
});


describe('ExamRunnerPage keyboard shortcuts', () => {
  const timed = () => ({ ...makeExamDetail(), exam_mode: 'timed' as const, session_kind: 'mock' as const });

  it('chooses an answer by its number, flags with F, and moves on with the arrow', async () => {
    const user = userEvent.setup();
    mockGetExamDetails.mockResolvedValue(timed());
    renderExamRunner();
    await screen.findByText('Question: Question 1');

    await user.keyboard('2');
    await waitFor(() => expect(mockSaveExamAnswer).toHaveBeenCalledWith(
      1, expect.objectContaining({ question_id: 1, selected_option_ids: [12] }),
    ), { timeout: 2000 });

    await user.keyboard('f');
    expect(await screen.findByRole('button', { name: 'Flagged' })).toBeInTheDocument();

    await user.keyboard('{ArrowRight}');
    expect(await screen.findByText('Question: Question 2')).toBeInTheDocument();

    await user.keyboard('{ArrowLeft}');
    expect(await screen.findByText('Question: Question 1')).toBeInTheDocument();
  });

  it('never submits the paper from the keyboard', async () => {
    const user = userEvent.setup();
    mockGetExamDetails.mockResolvedValue({ ...timed(), current_question_index: 1 });
    renderExamRunner();
    await screen.findByText('Question: Question 2');

    await user.keyboard('1');
    await user.keyboard('{ArrowRight}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(mockFinishExam).not.toHaveBeenCalled();
  });

  it('does not move on from an unanswered question in a timed paper', async () => {
    const user = userEvent.setup();
    mockGetExamDetails.mockResolvedValue(timed());
    renderExamRunner();
    await screen.findByText('Question: Question 1');

    await user.keyboard('{ArrowRight}');

    expect(screen.getByText('Question: Question 1')).toBeInTheDocument();
  });
});

describe('ExamRunnerPage while the server cannot be reached', () => {
  const UNREACHABLE = { isAxiosError: true, request: {} };
  const KEY = 'prepbench.draft.exam:1';
  const kept = () => JSON.parse(localStorage.getItem(KEY) ?? 'null')?.value ?? null;

  beforeEach(() => {
    connection.report('online');
  });

  it('keeps a picked answer on the device, never undoes it, and sends it when the server answers', async () => {
    const user = userEvent.setup();
    mockSaveExamAnswer.mockRejectedValue(UNREACHABLE);
    renderExamRunner();
    await screen.findByText('Question: Question 1');

    await user.click(screen.getByRole('button', { name: 'Select Option A' }));
    connection.report('unreachable');

    expect(await screen.findByText('Saved on this device · 1 answer not on the server yet', {}, { timeout: 3000 })).toBeInTheDocument();
    await openPalette(user);
    expect(screen.getByRole('button', { name: /Question 1, answered/ })).toBeInTheDocument();
    expect(kept()).toEqual([expect.objectContaining({ question_id: 1, selected_option_ids: [11] })]);

    mockSaveExamAnswer.mockReset().mockResolvedValue({});
    act(() => connection.report('online'));

    expect(await screen.findByText('Saved · every answer is on the server')).toBeInTheDocument();
    expect(mockSaveExamAnswer).toHaveBeenCalledWith(1, expect.objectContaining({ question_id: 1, selected_option_ids: [11] }));
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('will not submit the paper while answers are only on this device', async () => {
    const user = userEvent.setup();
    mockSaveExamAnswer.mockRejectedValue(UNREACHABLE);
    renderExamRunner();
    await screen.findByText('Question: Question 1');

    await user.click(screen.getByRole('button', { name: 'Select Option A' }));
    await openPalette(user);
    await user.click(screen.getByRole('button', { name: /Question 2,/ }));
    await user.click(await screen.findByRole('button', { name: 'Finish' }));
    await user.click(await screen.findByRole('button', { name: 'Yes, submit' }));

    expect(await screen.findByText(/1 answer is kept on this device but not on the server yet, so the paper was not submitted/)).toBeInTheDocument();
    expect(mockFinishExam).not.toHaveBeenCalled();
  });

  it('restores answers kept on the device when the paper is reopened, and sends them', async () => {
    localStorage.setItem(KEY, JSON.stringify({
      savedAt: new Date().toISOString(),
      value: [{
        question_id: 2, selected_option_ids: [22], time_spent_seconds: 9, confidence_level: 'not_set',
        is_flagged: true, is_bookmarked: false, current_question_index: 1,
      }],
    }));
    const user = userEvent.setup();
    renderExamRunner();

    // Back where the learner was, with the kept pick on screen.
    expect(await screen.findByText('Question: Question 2')).toBeInTheDocument();
    await openPalette(user);
    expect(screen.getByRole('button', { name: /Question 2, answered, flagged/ })).toBeInTheDocument();
    await waitFor(() => expect(mockSaveExamAnswer).toHaveBeenCalledWith(
      1, expect.objectContaining({ question_id: 2, selected_option_ids: [22], is_flagged: true }),
    ));
    expect(await screen.findByText('Saved · every answer is on the server')).toBeInTheDocument();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('does not sit a submitted paper again: no clock, no time-up, no writes', async () => {
    // A finished paper opened here used to draw its clock at zero, which "ran
    // out" on arrival and sent a save and a finish for a closed session.
    mockGetExamDetails.mockResolvedValue({
      ...makeExamDetail(), status: 'completed', exam_mode: 'timed', time_allowed_seconds: 600,
      start_time: '2026-01-01T00:00:00',
    });
    renderExamRunner();

    expect(await screen.findByRole('heading', { name: 'This paper has been submitted' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See the results' })).toHaveAttribute('href', '/exam-review/1');
    expect(screen.queryByText('Time is up')).not.toBeInTheDocument();
    expect(mockSaveExamAnswer).not.toHaveBeenCalled();
    expect(mockFinishExam).not.toHaveBeenCalled();
  });

  it('says when kept answers can no longer be added, because the paper was submitted', async () => {
    localStorage.setItem(KEY, JSON.stringify({
      savedAt: new Date().toISOString(),
      value: [{
        question_id: 1, selected_option_ids: [11], time_spent_seconds: 4, confidence_level: 'not_set',
        is_flagged: false, is_bookmarked: false, current_question_index: 0,
      }],
    }));
    mockGetExamDetails.mockResolvedValue({ ...makeExamDetail(), status: 'completed' });
    renderExamRunner();

    expect(await screen.findByText('1 answer kept on this device could not be added: this paper had already been submitted.')).toBeInTheDocument();
    expect(mockSaveExamAnswer).not.toHaveBeenCalled();
    // No longer waiting to be sent, and not thrown away: listed here until the learner removes it.
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(readUnrecorded(1)).toHaveLength(1);
    const list = screen.getByRole('region', { name: 'Answers not in the score' });
    expect(list).toHaveTextContent('Question 1: Option A');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Remove from this device' }));
    await user.click(await screen.findByRole('button', { name: 'Remove' }));
    expect(readUnrecorded(1)).toEqual([]);
    expect(screen.queryByText(/Question 1: Option A/)).toBeNull();
  });

  it('keeps and sends the answers of a paused paper: it was never submitted', async () => {
    localStorage.setItem(KEY, JSON.stringify({
      savedAt: new Date().toISOString(),
      value: [{
        question_id: 1, selected_option_ids: [11], time_spent_seconds: 4, confidence_level: 'not_set',
        is_flagged: false, is_bookmarked: false, current_question_index: 0,
      }],
    }));
    mockGetExamDetails.mockResolvedValue({ ...makeExamDetail(), status: 'paused' });
    renderExamRunner();
    await waitFor(() => expect(mockSaveExamAnswer).toHaveBeenCalledWith(1, expect.objectContaining({ question_id: 1, selected_option_ids: [11] })));
    expect(screen.queryByText(/already been submitted/)).toBeNull();
  });

  it('says which kept answers the server refused when it came back', async () => {
    const user = userEvent.setup();
    mockGetExamDetails.mockResolvedValue({
      ...makeExamDetail(),
      exam_mode: 'timed',
      session_kind: 'mock',
      time_allowed_seconds: 600,
    });
    mockSaveExamAnswer.mockRejectedValue(UNREACHABLE);
    renderExamRunner();
    await screen.findByText('Question: Question 1');
    await user.click(screen.getByRole('button', { name: 'Select Option A' }));
    await screen.findByText('Saved on this device · 1 answer not on the server yet', {}, { timeout: 3000 });

    // The server is back, and refuses what it is sent.
    mockSaveExamAnswer.mockReset().mockRejectedValue({
      isAxiosError: true, response: { status: 400, data: { detail: 'Time is up for this exam.' } },
    });
    connection.report('unreachable');
    act(() => connection.report('online'));

    expect(await screen.findByText(/One answer picked while the server could not be reached was not recorded\. Time is up for this exam\./)).toBeInTheDocument();
  });
});

describe('ExamRunnerPage practice flow', () => {
  it('checks an answer before moving on, then moves on', async () => {
    const user = userEvent.setup();
    renderExamRunner();
    await screen.findByText('Question: Question 1');

    // Nothing picked: the main button skips.
    expect(screen.getByRole('button', { name: 'Next' })).toBeInTheDocument();

    await user.click(screen.getByText('Select Option A'));
    await user.click(screen.getByRole('button', { name: 'Check answer' }));
    expect(await screen.findByText('Explanation')).toBeInTheDocument();
    expect(screen.getByText('Question: Question 1')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Question: Question 2')).toBeInTheDocument();
  });

  it('saves the answer on screen before Save & exit leaves', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/exam/1']}>
        <Routes>
          <Route path="/exam/:sessionId" element={<ExamRunnerPage />} />
          <Route path="/practice" element={<div>Practice hub</div>} />
        </Routes>
      </MemoryRouter>
    );
    await screen.findByText('Question: Question 1');

    await user.click(screen.getByText('Select Option B'));
    await user.click(screen.getByRole('button', { name: 'Save & exit' }));

    expect(await screen.findByText('Practice hub')).toBeInTheDocument();
    expect(mockSaveExamAnswer).toHaveBeenCalledWith(1, expect.objectContaining({ question_id: 1, selected_option_ids: [12] }));
  });

  it('offers no Save & exit on a timed paper, whose clock does not stop', async () => {
    mockGetExamDetails.mockResolvedValue(timedPaper());
    renderExamRunner();
    await screen.findByText('Question: Question 1');

    expect(screen.queryByRole('button', { name: 'Save & exit' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Finish' })).toBeInTheDocument();
    expect(screen.getByText('0 answered · 0 flagged · 2 remaining')).toBeInTheDocument();
  });
});

describe('ExamRunnerPage opened from Domain Home after its time ran out', () => {
  const Where = () => { const l = useLocation(); return <div data-testid="where">{`${l.pathname}${l.search}`}</div>; };
  const open = (entry: string) => render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/exam/:sessionId" element={<ExamRunnerPage />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
  const iso = (msAgo: number) => new Date(Date.now() - msAgo).toISOString();
  /** A timed paper, id 7, started `msAgo` before now, with `limit` seconds. */
  const paper = (msAgo: number, limit: number, over: Partial<ExamDetail> = {}): ExamDetail => ({
    ...makeExamDetail(), id: 7, exam_mode: 'timed', session_kind: 'mock', time_allowed_seconds: limit,
    start_time: iso(msAgo), ...over,
  });
  const flush = async () => { for (let i = 0; i < 6; i += 1) await act(async () => { await vi.advanceTimersByTimeAsync(0); }); };
  const unreachable = { isAxiosError: true, request: {} };
  const refused = { response: { status: 400, data: { detail: 'Time is up for this paper.' } } };
  const kept = (questionId: number) => ({
    question_id: questionId, selected_option_ids: [questionId * 10 + 1], time_spent_seconds: 3, confidence_level: 'not_set' as const,
    is_flagged: false, is_bookmarked: false, current_question_index: 0,
  });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    timer.fires = true;
    localStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
    timer.fires = false;
    prep.value = { provided: false };
    localStorage.clear();
  });

  it('asks before submitting, and submits nothing until the learner confirms', async () => {
    mockGetExamDetails.mockResolvedValue(paper(2 * 3600_000, 3600, { time_up: true, answered_questions: 3 }));
    open('/exam/7?timeUp=ask');
    await flush();
    expect(screen.getByRole('heading', { name: 'Time ran out on this paper' })).toBeInTheDocument();
    expect(screen.getByText('3 answers are already saved on the server.')).toBeInTheDocument();
    expect(screen.getByText(/it counts as a mock toward readiness/)).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    expect(mockFinishExam).not.toHaveBeenCalled();
    expect(mockSaveExamAnswer).not.toHaveBeenCalled();
    expect(screen.queryByText(/^Question: /)).toBeNull();
  });

  it("asks when the server has called time even though the browser's clock shows time left", async () => {
    mockGetExamDetails.mockResolvedValue(paper(30_000, 3600, { time_up: true, answered_questions: 4 }));
    open('/exam/7?timeUp=ask');
    await flush();
    expect(screen.getByRole('heading', { name: 'Time ran out on this paper' })).toBeInTheDocument();
    expect(screen.queryByText('Timer')).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    expect(mockFinishExam).not.toHaveBeenCalled();
    expect(mockSaveExamAnswer).not.toHaveBeenCalled();
  });

  it('a save the server refuses as late asks instead of submitting', async () => {
    mockGetExamDetails
      .mockResolvedValueOnce(paper(60_000, 3600))
      .mockResolvedValueOnce(paper(60_000, 3600, { time_up: true, answered_questions: 2 }));
    mockSaveExamAnswer.mockRejectedValue(refused);
    open('/exam/7?timeUp=ask');
    await flush();
    fireEvent.click(screen.getByText('Select Option A'));
    await act(async () => { await vi.advanceTimersByTimeAsync(600); });
    await flush();
    expect(screen.getByText('2 answers are already saved on the server.')).toBeInTheDocument();
    // Audit M11: the refused pick was never kept on this device, so it isn't counted as kept.
    expect(screen.getByText("Your last answer wasn't saved: the server had already called time.")).toBeInTheDocument();
    expect(screen.queryByText(/kept on this device/)).toBeNull();
    expect(mockFinishExam).not.toHaveBeenCalled();
  });

  it('after a refused save, focus moves to the time-up heading, which says what the server holds', async () => {
    mockGetExamDetails
      .mockResolvedValueOnce(paper(60_000, 3600))
      .mockResolvedValueOnce(paper(60_000, 3600, { time_up: true, answered_questions: 2 }));
    mockSaveExamAnswer.mockRejectedValue(refused);
    open('/exam/7?timeUp=ask');
    await flush();
    const option = screen.getByText('Select Option A');
    option.focus();
    fireEvent.click(option);
    await act(async () => { await vi.advanceTimersByTimeAsync(600); });
    await flush();
    const heading = screen.getByRole('heading', { name: 'Time ran out on this paper' });
    // The question view is gone; focus is on the panel's heading, not lost to the page.
    expect(heading).toHaveFocus();
    // Announced with what changed: what the server holds, and that the refused pick won't be sent.
    expect(heading).toHaveAccessibleDescription(
      "2 answers are already saved on the server. Your last answer wasn't saved: the server had already called time.",
    );
    // The heading is focusable by script only, so Tab goes on to the panel's controls in order.
    expect(heading).toHaveAttribute('tabindex', '-1');
    vi.useRealTimers(); // user-event waits on real timers
    const user = userEvent.setup();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Submit saved answers' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('link', { name: 'Not now' })).toHaveFocus();
  });

  it('a paper already out of time on load puts focus on the time-up heading', async () => {
    mockGetExamDetails.mockResolvedValue(paper(2 * 3600_000, 3600, { time_up: true, answered_questions: 3 }));
    open('/exam/7?timeUp=ask');
    await flush();
    const heading = screen.getByRole('heading', { name: 'Time ran out on this paper' });
    expect(heading).toHaveFocus();
    expect(heading).toHaveAccessibleDescription('3 answers are already saved on the server.');
  });

  it("without the marker, a refused save with the browser's time left is handled as today", async () => {
    mockGetExamDetails.mockResolvedValue(paper(60_000, 3600));
    mockSaveExamAnswer.mockRejectedValue(refused);
    open('/exam/7');
    await flush();
    fireEvent.click(screen.getByText('Select Option A'));
    await act(async () => { await vi.advanceTimersByTimeAsync(600); });
    await flush();
    expect(screen.getByText(/^That answer was not saved\./)).toBeInTheDocument();
    expect(screen.getByText(/^0 answered/)).toBeInTheDocument();
    expect(mockGetExamDetails).toHaveBeenCalledTimes(1);
    expect(mockFinishExam).not.toHaveBeenCalled();
  });

  it('a refused save whose re-read says time is left is handled as today', async () => {
    mockGetExamDetails.mockResolvedValue(paper(60_000, 3600));
    mockSaveExamAnswer.mockRejectedValue(refused);
    open('/exam/7?timeUp=ask');
    await flush();
    fireEvent.click(screen.getByText('Select Option A'));
    await act(async () => { await vi.advanceTimersByTimeAsync(600); });
    await flush();
    expect(mockGetExamDetails).toHaveBeenCalledTimes(2);
    expect(screen.getByText(/^That answer was not saved\./)).toBeInTheDocument();
    expect(screen.getByText(/^0 answered/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Time ran out on this paper' })).toBeNull();
  });

  it("a refused save whose re-read fails finishes nothing and says it couldn't check", async () => {
    mockGetExamDetails.mockResolvedValueOnce(paper(60_000, 3600)).mockRejectedValueOnce(new Error('offline'));
    mockSaveExamAnswer.mockRejectedValue(refused);
    open('/exam/7?timeUp=ask');
    await flush();
    fireEvent.click(screen.getByText('Select Option A'));
    await act(async () => { await vi.advanceTimersByTimeAsync(600); });
    await flush();
    expect(screen.getByText(/Couldn't check whether this paper's time ran out\./)).toBeInTheDocument();
    expect(screen.getByText(/^0 answered/)).toBeInTheDocument();
    expect(mockFinishExam).not.toHaveBeenCalled();
  });

  it('Submit saved answers sends the kept answers first, and the server decides which still count', async () => {
    storeKeptAnswers(7, [kept(1), kept(2)]);
    mockGetExamDetails.mockResolvedValue(paper(3610_000, 3600, { time_up: true, answered_questions: 0 }));
    // The first arrives inside the server's grace, the second after it.
    mockSaveExamAnswer.mockResolvedValueOnce({}).mockRejectedValueOnce(refused);
    mockFinishExam.mockResolvedValue({ answers: [{ question_id: 1, selected_option_ids: [11] }] });
    open('/exam/7?timeUp=ask');
    await flush();
    expect(screen.getByText(/^2 answers kept on this device aren't on the server yet\. Submitting sends them first/)).toBeInTheDocument();
    expect(mockSaveExamAnswer).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Submit saved answers' }));
    await flush();
    expect(mockSaveExamAnswer).toHaveBeenCalledTimes(2);
    expect(mockFinishExam).toHaveBeenCalledTimes(1);
    expect(mockSaveExamAnswer.mock.invocationCallOrder[1]).toBeLessThan(mockFinishExam.mock.invocationCallOrder[0]);
    expect(readKeptAnswers(7)).toEqual([]);
    // The late one isn't counted, isn't lost, and is named.
    expect(readUnrecorded(7).map((a) => a.question_id)).toEqual([2]);
    const dialog = screen.getByRole('dialog', { name: 'Time is up' });
    expect(dialog).toHaveTextContent("1 answer picked on this device isn't in the score");
    expect(dialog).toHaveTextContent('Question 2: Option A');
    expect(dialog).not.toHaveTextContent('Question 1:');
  });

  it('Submit saved answers submits nothing while the server cannot be reached, and keeps the answers', async () => {
    storeKeptAnswers(7, [kept(1), kept(2)]);
    mockGetExamDetails.mockResolvedValue(paper(3610_000, 3600, { time_up: true, answered_questions: 0 }));
    mockSaveExamAnswer.mockRejectedValue(unreachable);
    open('/exam/7?timeUp=ask');
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Submit saved answers' }));
    await flush();
    expect(mockFinishExam).not.toHaveBeenCalled();
    expect(readKeptAnswers(7)).toHaveLength(2);
    expect(screen.getByRole('alert')).toHaveTextContent(/The paper was not submitted: 2 answers are still only on this device/);
    expect(screen.getByRole('button', { name: 'Submit saved answers' })).toBeEnabled();
  });

  it('at zero, the paper is not submitted without answers the server never received', async () => {
    // The save gets no reply, but the server is back in time for the submit: it used to go through without them.
    storeKeptAnswers(7, [kept(2)]);
    mockGetExamDetails.mockResolvedValue(paper(3595_000, 3600));
    mockSaveExamAnswer.mockRejectedValue(unreachable);
    open('/exam/7');
    await flush();
    await act(async () => { await vi.advanceTimersByTimeAsync(5_500); });
    await flush();
    expect(mockFinishExam).not.toHaveBeenCalled();
    expect(readKeptAnswers(7).map((a) => a.question_id)).toContain(2);
    expect(screen.getByText(/^Time is up, but .* only on this device/)).toBeInTheDocument();

    // It tries again by itself, with nothing else to wake it.
    mockSaveExamAnswer.mockReset().mockResolvedValue({});
    await act(async () => { await vi.advanceTimersByTimeAsync(6_000); });
    await flush();
    expect(mockSaveExamAnswer).toHaveBeenCalledWith(7, expect.objectContaining({ question_id: 2, selected_option_ids: [21] }));
    expect(mockFinishExam).toHaveBeenCalledTimes(1);
    expect(readKeptAnswers(7)).toEqual([]);
    expect(screen.queryByText(/^Time is up, but/)).toBeNull();
  });

  /** As the real client does: every answer from the server says it is there, before the caller hears back. */
  const answering = (result: Promise<unknown>) => { connection.report('online'); return result; };

  it('an older kept answer is never sent after a newer one to the same question', async () => {
    connection.report('online');
    mockGetExamDetails.mockResolvedValue(paper(60_000, 3600));
    mockSaveExamAnswer.mockImplementation(() => { connection.report('unreachable'); return Promise.reject(unreachable); });
    open('/exam/7');
    await flush();
    fireEvent.click(screen.getByText('Select Option A'));
    await act(async () => { await vi.advanceTimersByTimeAsync(600); });
    expect(readKeptAnswers(7).map((a) => a.selected_option_ids)).toEqual([[11]]);

    // Back, and the learner's next pick is what finds out.
    mockSaveExamAnswer.mockReset().mockImplementation(() => answering(Promise.resolve({})));
    fireEvent.click(screen.getByText('Select Option B'));
    await act(async () => { await vi.advanceTimersByTimeAsync(600); });
    await flush();
    expect(mockSaveExamAnswer.mock.calls.map((c) => c[1].selected_option_ids)).toEqual([[12]]);
    expect(readKeptAnswers(7)).toEqual([]);
  });

  const broken = { response: { status: 500, data: 'Internal Server Error' } };

  it('an answer the server failed to save, with time left, waits and is sent again', async () => {
    connection.report('online');
    storeKeptAnswers(7, [kept(2)]);
    mockGetExamDetails.mockResolvedValue(paper(60_000, 3600));
    mockSaveExamAnswer.mockRejectedValue(broken);
    open('/exam/7');
    await flush();
    fireEvent.click(screen.getByText('Select Option A'));
    await act(async () => { await vi.advanceTimersByTimeAsync(600); });
    await flush();
    expect(readKeptAnswers(7).map((a) => a.question_id).sort()).toEqual([1, 2]);
    expect(readUnrecorded(7)).toEqual([]);
    expect(screen.queryByText(/That answer was not saved/)).toBeNull();

    mockSaveExamAnswer.mockReset().mockResolvedValue({});
    fireEvent.click(screen.getByText('Select Option B'));
    await act(async () => { await vi.advanceTimersByTimeAsync(600); });
    await flush();
    expect(readKeptAnswers(7)).toEqual([]);
    expect(mockSaveExamAnswer.mock.calls.map((c) => c[1].selected_option_ids)).toEqual([[12], [21]]);
  });

  it('at zero, one failed save is tried again before the paper is submitted', async () => {
    connection.report('online');
    mockGetExamDetails.mockResolvedValue(paper(3595_000, 3600));
    mockSaveExamAnswer.mockRejectedValue(broken);
    open('/exam/7');
    await flush();
    await act(async () => { await vi.advanceTimersByTimeAsync(3_000); });
    fireEvent.click(screen.getByText('Select Option A'));
    await act(async () => { await vi.advanceTimersByTimeAsync(3_000); });
    await flush();
    expect(mockFinishExam).not.toHaveBeenCalled();
    mockSaveExamAnswer.mockReset().mockResolvedValue({});
    await act(async () => { await vi.advanceTimersByTimeAsync(4_000); });
    await flush();
    expect(mockSaveExamAnswer).toHaveBeenCalledWith(7, expect.objectContaining({ selected_option_ids: [11] }));
    expect(mockFinishExam).toHaveBeenCalledTimes(1);
  });

  it('a server that never manages to save an answer cannot hold the paper open for ever', async () => {
    connection.report('online');
    storeKeptAnswers(7, [kept(2)]);
    mockGetExamDetails.mockResolvedValue(paper(3595_000, 3600));
    mockSaveExamAnswer.mockRejectedValue(broken);
    open('/exam/7');
    await flush();
    await act(async () => { await vi.advanceTimersByTimeAsync(20_000); });
    expect(mockFinishExam).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(40_000); });
    await flush();
    expect(mockFinishExam).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('dialog', { name: 'Time is up' })).toHaveTextContent('Question 2: Option A');
    expect(readUnrecorded(7).map((a) => a.question_id)).toEqual([2]);
  });

  // From the independent review of PR #138.

  const picks = () => readKeptAnswers(7).map((a) => a.selected_option_ids);

  it('a pick being sent is on the device already, so a reload never puts an older one over it', async () => {
    connection.report('online');
    mockGetExamDetails.mockResolvedValue(paper(60_000, 3600));
    mockSaveExamAnswer.mockRejectedValue(broken);
    const first = open('/exam/7');
    await flush();
    fireEvent.click(screen.getByText('Select Option A'));
    await act(async () => { await vi.advanceTimersByTimeAsync(600); });
    expect(picks()).toEqual([[11]]);

    // B is on its way, and the page goes before the reply does.
    mockSaveExamAnswer.mockReset().mockReturnValue(new Promise(() => {}));
    fireEvent.click(screen.getByText('Select Option B'));
    await act(async () => { await vi.advanceTimersByTimeAsync(600); });
    expect(mockSaveExamAnswer).toHaveBeenCalledWith(7, expect.objectContaining({ selected_option_ids: [12] }));
    expect(picks()).toEqual([[12]]);
    first.unmount();
    // A reload: only what is on the device is left.
    const onDevice = readKeptAnswers(7);
    clearAllExamCopies();
    storeKeptAnswers(7, onDevice);

    mockSaveExamAnswer.mockReset().mockResolvedValue({});
    open('/exam/7');
    await flush();
    expect(mockSaveExamAnswer.mock.calls.map((c) => c[1].selected_option_ids)).toEqual([[12]]);
    expect(picks()).toEqual([]);
  });

  it('a pick is on the device as soon as it is made, and leaving at once still sends it', async () => {
    connection.report('online');
    mockGetExamDetails.mockResolvedValue(paper(60_000, 3600));
    const page = open('/exam/7');
    await flush();
    fireEvent.click(screen.getByText('Select Option B'));
    expect(picks()).toEqual([[12]]);
    expect(mockSaveExamAnswer).not.toHaveBeenCalled();
    page.unmount();
    await flush();
    expect(mockSaveExamAnswer.mock.calls.map((c) => c[1].selected_option_ids)).toEqual([[12]]);
    expect(picks()).toEqual([]);
  });

  it('changing back to the answer the server has replaces the pick waiting on the device', async () => {
    connection.report('online');
    mockGetExamDetails.mockResolvedValue(paper(60_000, 3600, {
      answers: [{ question_id: 1, selected_option_ids: [11] }] as ExamDetail['answers'],
    }));
    mockSaveExamAnswer.mockReturnValue(new Promise(() => {}));
    open('/exam/7');
    await flush();
    fireEvent.click(screen.getByText('Select Option B'));
    await act(async () => { await vi.advanceTimersByTimeAsync(600); });
    fireEvent.click(screen.getByText('Select Option A'));
    await act(async () => { await vi.advanceTimersByTimeAsync(600); });
    expect(picks()).toEqual([[11]]);
  });

  it('at zero, a question nothing was changed on is not saved again over what another tab saved', async () => {
    connection.report('online');
    mockGetExamDetails.mockResolvedValue(paper(3595_000, 3600));
    open('/exam/7');
    await flush();
    await act(async () => { await vi.advanceTimersByTimeAsync(6_000); });
    await flush();
    expect(mockFinishExam).toHaveBeenCalledTimes(1);
    expect(mockSaveExamAnswer).not.toHaveBeenCalled();
  });

  it("keeps another tab's waiting answers, and sends them before it submits", async () => {
    connection.report('online');
    mockGetExamDetails.mockResolvedValue(paper(3590_000, 3600));
    mockSaveExamAnswer.mockRejectedValue(unreachable);
    open('/exam/7');
    await flush();
    storeKeptAnswers(7, [kept(2)]); // another tab, after this one loaded
    fireEvent.click(screen.getByText('Select Option B'));
    await act(async () => { await vi.advanceTimersByTimeAsync(600); });
    expect(readKeptAnswers(7).map((a) => a.question_id).sort()).toEqual([1, 2]);

    mockSaveExamAnswer.mockReset().mockResolvedValue({});
    await act(async () => { await vi.advanceTimersByTimeAsync(12_000); });
    await flush();
    expect(mockSaveExamAnswer.mock.calls.map((c) => c[1].question_id).sort()).toEqual([1, 2]);
    expect(mockFinishExam).toHaveBeenCalledTimes(1);
    expect(mockSaveExamAnswer.mock.invocationCallOrder[1]).toBeLessThan(mockFinishExam.mock.invocationCallOrder[0]);
    expect(picks()).toEqual([]);
  });

  it('of a kept answer another tab has replaced, or has sent, only the newer one is sent from here', async () => {
    connection.report('online');
    storeKeptAnswers(7, [kept(1), kept(2)]);
    mockGetExamDetails.mockResolvedValue(paper(60_000, 3600));
    mockSaveExamAnswer.mockImplementation(() => { connection.report('unreachable'); return Promise.reject(unreachable); });
    open('/exam/7');
    await flush();
    // The other tab sent question 2's, then picked again on question 1.
    storeKeptAnswers(7, [{ ...kept(1), selected_option_ids: [12] }]);
    mockSaveExamAnswer.mockReset().mockResolvedValue({});
    act(() => connection.report('online'));
    await flush();
    expect(mockSaveExamAnswer.mock.calls.map((c) => c[1].selected_option_ids)).toEqual([[12]]);
    expect(picks()).toEqual([]);
  });

  // From the second review.

  /** Kept after a failed save, with the server working again and time left. */
  const keptAnswerThenRecovery = async (msAgo = 60_000) => {
    connection.report('online');
    mockGetExamDetails.mockResolvedValue(paper(msAgo, 3600));
    mockSaveExamAnswer.mockRejectedValue(broken);
    open('/exam/7');
    await flush();
    fireEvent.click(screen.getByText('Select Option A'));
    await act(async () => { await vi.advanceTimersByTimeAsync(1_600); });
    expect(picks()).toEqual([[11]]);
    mockSaveExamAnswer.mockReset().mockResolvedValue({});
  };

  it('a waiting answer changed and changed back is sent before the submit, however soon that comes', async () => {
    await keptAnswerThenRecovery();
    fireEvent.click(screen.getByText('Select Option B'));
    fireEvent.click(screen.getByText('Select Option A'));
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, submit' }));
    await flush();
    expect(mockFinishExam).toHaveBeenCalledTimes(1);
    expect(mockSaveExamAnswer.mock.calls.map((c) => c[1].selected_option_ids)).toEqual([[11]]);
    expect(picks()).toEqual([]);
  });

  it('the same when the clock runs out in that moment', async () => {
    await keptAnswerThenRecovery(3598_000);
    fireEvent.click(screen.getByText('Select Option B'));
    fireEvent.click(screen.getByText('Select Option A'));
    await act(async () => { await vi.advanceTimersByTimeAsync(450); });
    await flush();
    expect(mockFinishExam).toHaveBeenCalledTimes(1);
    expect(mockSaveExamAnswer.mock.calls.map((c) => c[1].selected_option_ids)).toEqual([[11]]);
    expect(picks()).toEqual([]);
  });

  it("a submit sends another tab's newer answer to a question this tab has waiting", async () => {
    await keptAnswerThenRecovery();
    storeKeptAnswers(7, [{ ...kept(1), selected_option_ids: [12] }]);
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, submit' }));
    await flush();
    expect(mockSaveExamAnswer.mock.calls.map((c) => c[1].selected_option_ids)).toEqual([[12]]);
    expect(mockFinishExam).toHaveBeenCalledTimes(1);
  });

  /** A server that takes its time to fail. */
  const slowlyBroken = () => new Promise((_, reject) => { setTimeout(() => reject(broken), 2_000); });

  it('a submit under way when the clock runs out does not stop the paper going in by itself', async () => {
    connection.report('online');
    storeKeptAnswers(7, [kept(2)]);
    mockGetExamDetails.mockResolvedValue(paper(3595_000, 3600));
    mockSaveExamAnswer.mockRejectedValue(broken);
    open('/exam/7');
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
    await flush();
    mockSaveExamAnswer.mockReset().mockImplementation(slowlyBroken);
    await act(async () => { await vi.advanceTimersByTimeAsync(4_000); });
    fireEvent.click(screen.getByRole('button', { name: 'Yes, submit' }));
    await act(async () => { await vi.advanceTimersByTimeAsync(4_000); }); // zero passes meanwhile
    expect(mockFinishExam).not.toHaveBeenCalled();
    // Working again, inside the grace: nothing more is pressed.
    mockSaveExamAnswer.mockReset().mockResolvedValue({});
    await act(async () => { await vi.advanceTimersByTimeAsync(8_000); });
    await flush();
    expect(mockSaveExamAnswer).toHaveBeenCalledWith(7, expect.objectContaining({ question_id: 2, selected_option_ids: [21] }));
    expect(mockFinishExam).toHaveBeenCalledTimes(1);
  });

  it('a submit pressed between the tries after time is up does not end them', async () => {
    connection.report('online');
    storeKeptAnswers(7, [kept(2)]);
    mockGetExamDetails.mockResolvedValue(paper(3598_000, 3600));
    mockSaveExamAnswer.mockImplementation(slowlyBroken);
    open('/exam/7');
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
    await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });
    fireEvent.click(screen.getByRole('button', { name: 'Yes, submit' }));
    await act(async () => { await vi.advanceTimersByTimeAsync(20_000); });
    expect(mockFinishExam).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(25_000); });
    await flush();
    expect(mockFinishExam).toHaveBeenCalledTimes(1);
    expect(readUnrecorded(7).map((a) => a.question_id)).toEqual([2]);
  });

  it('a pick made while the server is asked about the time is not lost with the older one it refused', async () => {
    connection.report('online');
    let answerReRead: (d: ExamDetail) => void = () => {};
    mockGetExamDetails.mockResolvedValueOnce(paper(60_000, 3600))
      .mockReturnValueOnce(new Promise((resolve) => { answerReRead = resolve; }));
    mockSaveExamAnswer.mockRejectedValueOnce(refused).mockRejectedValue(broken);
    open('/exam/7?timeUp=ask');
    await flush();
    fireEvent.click(screen.getByText('Select Option A'));
    await act(async () => { await vi.advanceTimersByTimeAsync(600); });
    fireEvent.click(screen.getByText('Select Option B'));
    await act(async () => { await vi.advanceTimersByTimeAsync(600); });
    await act(async () => { answerReRead(paper(60_000, 3600, { time_up: true })); });
    await flush();
    expect(screen.getByRole('heading', { name: 'Time ran out on this paper' })).toBeInTheDocument();
    expect([...readKeptAnswers(7), ...readUnrecorded(7)].map((a) => a.selected_option_ids)).toContainEqual([12]);
  });

  it('a pick made while Next was still saving is sent when the learner moves on again at once', async () => {
    connection.report('online');
    mockGetExamDetails.mockResolvedValue(paper(60_000, 3600));
    let saved: (v: unknown) => void = () => {};
    mockSaveExamAnswer.mockReturnValueOnce(new Promise((resolve) => { saved = resolve; })).mockResolvedValue({});
    open('/exam/7');
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await flush();
    fireEvent.click(screen.getByText('Select Option B'));
    await act(async () => { saved({}); });
    await flush();
    expect(screen.getByText('Question: Question 2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await flush();
    expect(mockSaveExamAnswer).toHaveBeenCalledWith(7, expect.objectContaining({ question_id: 1, selected_option_ids: [12] }));
    expect(picks()).toEqual([]);
  });

  it('never says every answer is on the server beside one that was refused', async () => {
    connection.report('online');
    storeKeptAnswers(7, [kept(1), kept(2)]);
    mockGetExamDetails.mockResolvedValue(paper(60_000, 3600));
    mockSaveExamAnswer.mockRejectedValueOnce(refused).mockResolvedValue({});
    open('/exam/7');
    await flush();
    expect(screen.getByText(/One answer picked while the server could not be reached was not recorded/)).toBeInTheDocument();
    expect(screen.queryByText(/every answer is on the server/)).toBeNull();
  });

  it('says when an answer that was cleared here is still in the paper', async () => {
    connection.report('online');
    storeKeptAnswers(7, [{ ...kept(2), selected_option_ids: [] }]);
    const answers = [{ question_id: 2, selected_option_ids: [21] }] as ExamDetail['answers'];
    mockGetExamDetails.mockResolvedValue(paper(3595_000, 3600, { answers }));
    mockSaveExamAnswer.mockRejectedValue(broken);
    mockFinishExam.mockResolvedValue({ answers });
    open('/exam/7');
    await flush();
    await act(async () => { await vi.advanceTimersByTimeAsync(50_000); });
    await flush();
    expect(screen.getByRole('dialog', { name: 'Time is up' })).toHaveTextContent(
      "You cleared question 2, but the server couldn't save that, so its earlier answer was scored.",
    );
  });

  it('a browser that refuses storage still sends what the page holds, and says it is only in this tab', async () => {
    connection.report('online');
    // Replaced whole: jsdom's own storage, which CI's Node uses, can't have one method overridden.
    vi.stubGlobal('localStorage', {
      length: 0, key: () => null, getItem: () => null, removeItem: () => {}, clear: () => {}, setItem: () => { throw new Error('full'); },
    });
    try {
      mockGetExamDetails.mockResolvedValue(paper(60_000, 3600));
      mockSaveExamAnswer.mockImplementation(() => { connection.report('unreachable'); return Promise.reject(unreachable); });
      open('/exam/7');
      await flush();
      fireEvent.click(screen.getByText('Select Option A'));
      await act(async () => { await vi.advanceTimersByTimeAsync(600); });
      expect(screen.getByText(/held in this tab only, so closing it loses them/)).toBeInTheDocument();
      mockSaveExamAnswer.mockReset().mockResolvedValue({});
      act(() => connection.report('online'));
      await flush();
      expect(mockSaveExamAnswer.mock.calls.map((c) => c[1].selected_option_ids)).toEqual([[11]]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  // From the randomised check: random picks, moves, reloads and server failures against a model server.

  /** The answers a server holds, taking each save when it replies, as slowly as told. */
  const slowServer = () => {
    const holds = new Map<number, number[]>();
    let wait = 0;
    let fails = false;
    mockSaveExamAnswer.mockImplementation((_: number, req: { question_id: number; selected_option_ids: number[] }) => {
      const failing = fails;
      return new Promise((resolve, reject) => {
        setTimeout(() => {
          if (failing) { reject(broken); return; }
          holds.set(req.question_id, req.selected_option_ids);
          resolve({});
        }, wait);
      });
    });
    const answers = () => [...holds].map(([question_id, selected_option_ids]) => ({ question_id, selected_option_ids })) as ExamDetail['answers'];
    mockFinishExam.mockImplementation(() => Promise.resolve({ answers: answers() }));
    return {
      holds, answers,
      set(next: { wait?: number; fails?: boolean }) { wait = next.wait ?? wait; fails = next.fails ?? fails; },
    };
  };
  const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

  it('a paper left while its saves were slow never sends an old pick over one made since', async () => {
    connection.report('online');
    const server = slowServer();
    mockGetExamDetails.mockImplementation(() => Promise.resolve(paper(60_000, 3600, { answers: server.answers() })));
    server.set({ wait: 4_000 });
    const first = open('/exam/7');
    await flush();
    fireEvent.click(screen.getByText('Select Option A'));
    await pass(600);
    fireEvent.click(screen.getByText('Select Option B')); // waits behind A
    await pass(600);
    first.unmount();
    server.set({ wait: 100 });
    open('/exam/7');
    await flush();
    fireEvent.click(screen.getByText('Select Option A'));
    await pass(20_000);
    expect(server.holds.get(1)).toEqual([11]);
    expect(picks()).toEqual([]);
  });

  it('a paper that was left never submits itself', async () => {
    connection.report('online');
    const server = slowServer();
    mockGetExamDetails.mockResolvedValue(paper(3598_000, 3600));
    server.set({ wait: 2_000, fails: true });
    const page = open('/exam/7');
    await flush();
    fireEvent.click(screen.getByText('Select Option A'));
    await pass(4_000); // time is up, and a try is on its way
    page.unmount();
    server.set({ wait: 0, fails: false });
    await pass(60_000);
    expect(mockFinishExam).not.toHaveBeenCalled();
    expect([...picks(), ...server.holds.values()]).toContainEqual([11]);
  });

  it("what is on a screen nobody touched is never saved over another tab's pick", async () => {
    connection.report('online');
    const server = slowServer();
    mockGetExamDetails.mockResolvedValue(paper(3570_000, 3600));
    server.set({ wait: 0, fails: true });
    open('/exam/7');
    await flush();
    storeKeptAnswers(7, [{ ...kept(1), selected_option_ids: [12] }]);
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, submit' }));
    await flush();
    server.set({ fails: false });
    await pass(35_000);
    await flush();
    expect(mockSaveExamAnswer.mock.calls.map((c) => c[1].selected_option_ids).every((ids) => ids.join() === '12')).toBe(true);
    expect(server.holds.get(1)).toEqual([12]);
    expect(mockFinishExam).toHaveBeenCalledTimes(1);
  });

  it("the screen shows another tab's newer pick once this one sends it", async () => {
    connection.report('online');
    await keptAnswerThenRecovery();
    storeKeptAnswers(7, [{ ...kept(1), selected_option_ids: [] }]); // cleared there
    connection.report('unreachable');
    act(() => connection.report('online'));
    await flush();
    await openPaletteNow();
    expect(screen.getByRole('button', { name: /Question 1, unanswered/ })).toBeInTheDocument();
  });
  const openPaletteNow = async () => { fireEvent.click(screen.getByRole('button', { name: 'Questions' })); await flush(); };

  it('a save that fails after another tab has saved a newer pick does not come back', async () => {
    connection.report('online');
    const server = slowServer();
    mockGetExamDetails.mockResolvedValue(paper(60_000, 3600));
    server.set({ wait: 3_000, fails: true });
    open('/exam/7');
    await flush();
    fireEvent.click(screen.getByText('Select Option A'));
    await pass(1_000);
    storeKeptAnswers(7, [{ ...kept(1), selected_option_ids: [12] }]); // picked in the other tab,
    storeKeptAnswers(7, []); // and saved there
    await pass(4_000);
    expect(picks()).toEqual([]);
    server.set({ wait: 0, fails: false });
    connection.report('unreachable');
    act(() => connection.report('online'));
    await flush();
    expect(server.holds.has(1)).toBe(false);
  });

  it('a pick made during the last send is sent too, before the paper goes in', async () => {
    connection.report('online');
    const server = slowServer();
    storeKeptAnswers(7, [kept(2)]);
    mockGetExamDetails.mockResolvedValue(paper(3595_000, 3600));
    mockSaveExamAnswer.mockRejectedValueOnce(broken);
    server.set({ wait: 1_000 });
    open('/exam/7');
    await flush();
    await pass(5_300); // zero, and question 2's answer on its way
    fireEvent.click(screen.getByText('Select Option B'));
    await pass(6_000);
    await flush();
    expect(server.holds.get(1)).toEqual([12]);
    expect(mockFinishExam).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('dialog', { name: 'Time is up' })).not.toHaveTextContent("isn't in the score");
  });

  it('a slow save of an older pick, refused after the paper closed, does not replace the newer one listed', async () => {
    connection.report('online');
    mockGetExamDetails.mockResolvedValue(paper(3599_000, 3600));
    let submitted: (v: unknown) => void = () => {};
    let refuse: (v: unknown) => void = () => {};
    mockFinishExam.mockReturnValue(new Promise((resolve) => { submitted = resolve; }));
    mockSaveExamAnswer.mockReturnValueOnce(new Promise((_, reject) => { refuse = reject; })).mockRejectedValue(refused);
    open('/exam/7');
    await flush();
    await pass(1_000); // zero: the paper is on its way in
    fireEvent.click(screen.getByText('Select Option A'));
    await pass(600);
    fireEvent.click(screen.getByText('Select Option B'));
    await act(async () => { submitted({ answers: [] }); });
    await act(async () => { refuse(refused); });
    await pass(1_000);
    expect([...readKeptAnswers(7), ...readUnrecorded(7)].map((a) => a.selected_option_ids)).toEqual([[12]]);
  });

  it.each([
    ['is refused too', () => mockSaveExamAnswer.mockRejectedValueOnce(refused)],
    ['is saved', () => mockSaveExamAnswer.mockResolvedValueOnce({})],
  ])('a newer pick the server refused stays listed when the older one put back in its place %s', async (_, theOlder) => {
    connection.report('online');
    mockGetExamDetails.mockResolvedValue(paper(60_000, 3600));
    mockSaveExamAnswer.mockRejectedValueOnce(broken).mockRejectedValueOnce(refused);
    theOlder();
    open('/exam/7');
    await flush();
    fireEvent.click(screen.getByText('Select Option A'));
    await pass(600); // fails, and waits
    fireEvent.click(screen.getByText('Select Option B'));
    await pass(600); // refused, with time left: A is the answer again
    expect(picks()).toEqual([[11]]);
    connection.report('unreachable');
    act(() => connection.report('online'));
    await flush();
    expect(mockSaveExamAnswer.mock.calls.map((c) => c[1].selected_option_ids)).toEqual([[11], [12], [11]]);
    expect(picks()).toEqual([]);
    expect(readUnrecorded(7).map((a) => a.selected_option_ids)).toEqual([[12]]);
    // Still what the learner chose, on the screen that says it was not saved.
    expect(screen.getByText('On screen: 12')).toBeInTheDocument();
  });

  it('a refused pick the server takes on a second try is no longer listed', async () => {
    connection.report('online');
    mockGetExamDetails.mockResolvedValue(paper(60_000, 3600));
    mockSaveExamAnswer.mockRejectedValueOnce(refused).mockResolvedValue({});
    open('/exam/7');
    await flush();
    fireEvent.click(screen.getByText('Select Option B'));
    await pass(600);
    expect(readUnrecorded(7).map((a) => a.selected_option_ids)).toEqual([[12]]);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await pass(1_000);
    expect(mockSaveExamAnswer.mock.calls.map((c) => c[1].selected_option_ids)).toEqual([[12], [12]]);
    expect(readUnrecorded(7)).toEqual([]);
  });

  it('coming back to a question shows the pick made as the page was leaving it', async () => {
    connection.report('online');
    const server = slowServer();
    mockGetExamDetails.mockResolvedValue(paper(3595_000, 3600));
    server.set({ wait: 2_000, fails: true });
    open('/exam/7');
    await flush();
    fireEvent.click(screen.getByText('Select Option A'));
    await pass(4_000); // failed once already
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await pass(900);
    fireEvent.click(screen.getByText('Select Option B')); // Next is still saving, and time is about to run out
    await pass(5_000);
    expect(screen.getByText('Question: Question 2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await pass(5_000);
    expect(screen.getByText('On screen: 12')).toBeInTheDocument();
  });

  it('a paper opened as a save from the last visit lands shows that answer', async () => {
    connection.report('online');
    const server = slowServer();
    mockGetExamDetails.mockResolvedValue(paper(60_000, 3600));
    server.set({ wait: 1_000 });
    const first = open('/exam/7');
    await flush();
    fireEvent.click(screen.getByText('Select Option A'));
    await pass(600);
    first.unmount();
    // Read before the save lands, answered after it has left the device.
    mockGetExamDetails.mockImplementation(() => {
      const asRead = paper(60_000, 3600, { answers: server.answers() });
      return new Promise((resolve) => { setTimeout(() => resolve(asRead), 2_000); });
    });
    open('/exam/7');
    await pass(5_000);
    await openPaletteNow();
    expect(picks()).toEqual([]);
    expect(screen.getByRole('button', { name: /Question 1, answered/ })).toBeInTheDocument();
  });

  it('a pick sent as the page is left stays on the device when that fails', async () => {
    connection.report('online');
    mockGetExamDetails.mockResolvedValue(paper(60_000, 3600));
    mockSaveExamAnswer.mockRejectedValue(broken);
    const page = open('/exam/7');
    await flush();
    fireEvent.click(screen.getByText('Select Option B'));
    page.unmount();
    await flush();
    expect(mockSaveExamAnswer).toHaveBeenCalledTimes(1);
    expect(picks()).toEqual([[12]]);
  });

  it("picking again and again after time is up can't use up the server's grace", async () => {
    connection.report('online');
    mockGetExamDetails.mockResolvedValue(paper(3599_000, 3600));
    mockSaveExamAnswer.mockRejectedValue(broken);
    open('/exam/7');
    await flush();
    fireEvent.click(screen.getByText('Select Option A'));
    for (let second = 0; second < 30; second += 1) {
      await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
      fireEvent.click(screen.getByText(second % 2 ? 'Select Option A' : 'Select Option B'));
    }
    expect(mockFinishExam).not.toHaveBeenCalled(); // 29 s after the deadline
    await act(async () => { await vi.advanceTimersByTimeAsync(12_000); });
    await flush();
    expect(mockFinishExam).toHaveBeenCalledTimes(1);
    expect(readUnrecorded(7).map((a) => a.question_id)).toEqual([1]);
  });

  it('pressing Submit saved answers again and again drops nothing the server could still take', async () => {
    connection.report('online');
    storeKeptAnswers(7, [kept(1)]);
    mockGetExamDetails.mockResolvedValue(paper(3602_000, 3600, { time_up: true }));
    mockSaveExamAnswer.mockRejectedValue(broken);
    open('/exam/7?timeUp=ask');
    await flush();
    for (let press = 0; press < 6; press += 1) {
      fireEvent.click(screen.getByRole('button', { name: 'Submit saved answers' }));
      await flush();
    }
    expect(mockFinishExam).not.toHaveBeenCalled();
    expect(picks()).toEqual([[11]]);

    // Past the grace the server could only refuse it, so the paper goes in and the answer is listed.
    await act(async () => { await vi.advanceTimersByTimeAsync(40_000); });
    fireEvent.click(screen.getByRole('button', { name: 'Submit saved answers' }));
    await flush();
    expect(mockFinishExam).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('dialog', { name: 'Time is up' })).toHaveTextContent('Question 1: Option A');
  });

  it('an older kept answer never takes the place of a newer refused one', async () => {
    connection.report('online');
    mockGetExamDetails.mockResolvedValue(paper(3598_000, 3600));
    mockSaveExamAnswer.mockImplementation(() => { connection.report('unreachable'); return Promise.reject(unreachable); });
    open('/exam/7');
    await flush();
    fireEvent.click(screen.getByText('Select Option A'));
    await act(async () => { await vi.advanceTimersByTimeAsync(40_000); });
    expect(picks()).toEqual([[11]]);

    mockSaveExamAnswer.mockReset().mockImplementation(() => answering(Promise.reject(refused)));
    fireEvent.click(screen.getByText('Select Option B'));
    await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });
    await flush();
    expect(readUnrecorded(7).map((a) => a.selected_option_ids)).toEqual([[12]]);
    expect(screen.getByRole('dialog', { name: 'Time is up' })).toHaveTextContent('Question 1: Option B');
  });

  it('at zero, a submit the server failed is tried again by itself', async () => {
    connection.report('online');
    mockGetExamDetails.mockResolvedValue(paper(3595_000, 3600));
    mockFinishExam.mockRejectedValueOnce(broken);
    open('/exam/7');
    await flush();
    await act(async () => { await vi.advanceTimersByTimeAsync(6_000); });
    expect(mockFinishExam).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/^Time is up, but the paper hasn't been submitted/)).toHaveTextContent('tried again');
    await act(async () => { await vi.advanceTimersByTimeAsync(4_000); });
    await flush();
    expect(mockFinishExam).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('dialog', { name: 'Time is up' })).toBeInTheDocument();
  });

  it('a submit whose reply was lost goes through when it is pressed again', async () => {
    connection.report('online');
    mockGetExamDetails.mockResolvedValue(paper(60_000, 3600));
    open('/exam/7');
    await flush();
    fireEvent.click(screen.getByText('Select Option A'));
    await act(async () => { await vi.advanceTimersByTimeAsync(600); });
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
    await flush();
    mockFinishExam.mockRejectedValueOnce(unreachable);
    fireEvent.click(screen.getByRole('button', { name: 'Yes, submit' }));
    await flush();
    // The server did submit it, so it now refuses every save.
    mockSaveExamAnswer.mockRejectedValue({ response: { status: 400, data: { detail: 'Cannot modify answer for completed exam.' } } });
    fireEvent.click(screen.getByRole('button', { name: 'Yes, submit' }));
    await flush();
    expect(mockFinishExam).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('where')).toHaveTextContent('/exam-review/7');
  });

  it('the time-up panel counts an answer as saved once it has been sent', async () => {
    connection.report('online');
    storeKeptAnswers(7, [kept(1), kept(2)]);
    mockGetExamDetails.mockResolvedValue(paper(3602_000, 3600, { time_up: true, answered_questions: 0 }));
    mockSaveExamAnswer.mockResolvedValueOnce({ answered_questions: 1 }).mockRejectedValue(unreachable);
    open('/exam/7?timeUp=ask');
    await flush();
    expect(screen.getByText('0 answers are already saved on the server.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Submit saved answers' }));
    await flush();
    expect(screen.getByText('1 answer is already saved on the server.')).toBeInTheDocument();
    expect(screen.getByText(/^1 answer kept on this device isn't on the server yet/)).toBeInTheDocument();
  });

  it('a refused answer on screen stops the submit once, then lets the learner go on without it', async () => {
    connection.report('online');
    mockGetExamDetails.mockResolvedValue(paper(60_000, 3600, { questions: [paper(0, 3600).questions[0]], question_ids_order: [1] }));
    open('/exam/7');
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
    await flush();
    // Picked behind the open dialog, so submitting is what saves it.
    mockSaveExamAnswer.mockRejectedValue({ response: { status: 400, data: { detail: 'That option is gone.' } } });
    fireEvent.click(screen.getByText('Select Option A'));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, submit' }));
    await flush();
    expect(mockFinishExam).not.toHaveBeenCalled();
    expect(screen.getByText(/That option is gone\. The paper was not submitted/)).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(500); }); // the dialog closes

    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, submit' }));
    await flush();
    expect(mockFinishExam).toHaveBeenCalledTimes(1);
  });

  it('a refused pick is not forgotten because the question was saved again without it', async () => {
    connection.report('online');
    addUnrecorded(7, { ...kept(1), selected_option_ids: [12] });
    mockGetExamDetails.mockResolvedValue(paper(60_000, 3600, {
      answers: [{ question_id: 1, selected_option_ids: [11] }] as ExamDetail['answers'],
    }));
    open('/exam/7');
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await flush();
    expect(mockSaveExamAnswer).toHaveBeenCalledWith(7, expect.objectContaining({ question_id: 1, selected_option_ids: [11] }));
    expect(readUnrecorded(7).map((a) => a.selected_option_ids)).toEqual([[12]]);
  });

  it('counts only answers as kept, not the questions passed by', async () => {
    storeKeptAnswers(7, [kept(1), { ...kept(2), selected_option_ids: [] }]);
    mockGetExamDetails.mockResolvedValue(paper(3610_000, 3600, { time_up: true, answered_questions: 0 }));
    open('/exam/7?timeUp=ask');
    await flush();
    expect(screen.getByText(/^1 answer kept on this device isn't on the server yet/)).toBeInTheDocument();
  });

  it('a submitted paper says nothing about kept answers the server already has', async () => {
    storeKeptAnswers(7, [kept(1)]);
    mockGetExamDetails.mockResolvedValue(paper(2 * 3600_000, 3600, {
      status: 'completed', answers: [{ question_id: 1, selected_option_ids: [11] }] as ExamDetail['answers'],
    }));
    open('/exam/7');
    await flush();
    expect(screen.getByRole('heading', { name: 'This paper has been submitted' })).toBeInTheDocument();
    expect(screen.queryByText(/could not be added|isn't in the score/)).toBeNull();
  });

  it('the answer on screen that the server refuses at zero is kept and named', async () => {
    mockGetExamDetails.mockResolvedValue(paper(3595_000, 3600));
    mockSaveExamAnswer.mockRejectedValue(refused);
    open('/exam/7');
    await flush();
    await act(async () => { await vi.advanceTimersByTimeAsync(4_800); });
    fireEvent.click(screen.getByText('Select Option B'));
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
    await flush();
    expect(mockFinishExam).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('dialog', { name: 'Time is up' })).toHaveTextContent('Question 1: Option B');
    expect(readUnrecorded(7).map((a) => a.selected_option_ids)).toEqual([[12]]);
  });

  it('an answer already on the server is never called unrecorded because re-saving it came late', async () => {
    const answers = [{ question_id: 1, selected_option_ids: [11] }] as ExamDetail['answers'];
    mockGetExamDetails.mockResolvedValue(paper(2 * 3600_000, 3600, { time_up: true, answers }));
    mockSaveExamAnswer.mockRejectedValue(refused);
    mockFinishExam.mockResolvedValue({ answers });
    open('/exam/7');
    await flush();
    expect(mockFinishExam).toHaveBeenCalledWith(7);
    expect(screen.getByRole('dialog', { name: 'Time is up' })).not.toHaveTextContent(/isn't in the score|Question 1/);
  });

  it('an answer saved later replaces one the server had refused', async () => {
    addUnrecorded(7, kept(1));
    mockGetExamDetails.mockResolvedValue(paper(60_000, 3600));
    open('/exam/7');
    await flush();
    fireEvent.click(screen.getByText('Select Option B'));
    await act(async () => { await vi.advanceTimersByTimeAsync(600); });
    await flush();
    expect(readUnrecorded(7)).toEqual([]);
  });

  it('after Submit saved answers, the refused pick is never sent', async () => {
    mockGetExamDetails
      .mockResolvedValueOnce(paper(60_000, 3600))
      .mockResolvedValueOnce(paper(60_000, 3600, { time_up: true, answered_questions: 2 }));
    mockSaveExamAnswer.mockRejectedValue(refused);
    open('/exam/7?timeUp=ask');
    await flush();
    fireEvent.click(screen.getByText('Select Option A'));
    await act(async () => { await vi.advanceTimersByTimeAsync(600); });
    await flush();
    const before = mockSaveExamAnswer.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Submit saved answers' }));
    await flush();
    expect(mockFinishExam).toHaveBeenCalledTimes(1);
    expect(mockSaveExamAnswer.mock.calls.length).toBe(before);
    const dialog = screen.getByRole('dialog', { name: 'Time is up' });
    // Audit M11: it says what this submit did, not the countdown's "every answer saved in time".
    expect(dialog).toHaveTextContent('The paper was submitted with the answers saved on the server.');
    // The refused pick isn't in it, and isn't gone either.
    expect(dialog).toHaveTextContent('Question 1: Option A');
    expect(dialog).not.toHaveTextContent('saved in time');
  });

  it('while it asks, the server coming back sends nothing and submits nothing', async () => {
    storeKeptAnswers(7, [kept(1)]);
    connection.report('unreachable');
    mockGetExamDetails.mockResolvedValue(paper(2 * 3600_000, 3600, { time_up: true, answered_questions: 1 }));
    open('/exam/7?timeUp=ask');
    await flush();
    act(() => connection.report('online'));
    await flush();
    expect(mockSaveExamAnswer).not.toHaveBeenCalled();
    expect(mockFinishExam).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Time ran out on this paper' })).toBeInTheDocument();
  });

  it('Not now leaves the paper unfinished', async () => {
    storeKeptAnswers(7, [kept(1)]);
    mockGetExamDetails.mockResolvedValue(paper(2 * 3600_000, 3600, { time_up: true, answered_questions: 1 }));
    open('/exam/7?timeUp=ask');
    await flush();
    fireEvent.click(screen.getByRole('link', { name: 'Not now' }));
    await flush();
    expect(screen.getByTestId('where').textContent).toBe('/');
    expect(mockSaveExamAnswer).not.toHaveBeenCalled();
    expect(mockFinishExam).not.toHaveBeenCalled();
    expect(readKeptAnswers(7)).toHaveLength(1);
  });

  it("a drill's panel has no readiness line", async () => {
    mockGetExamDetails.mockResolvedValue(paper(2 * 3600_000, 600, { session_kind: 'drill', time_up: true, answered_questions: 1 }));
    open('/exam/7?timeUp=ask');
    await flush();
    expect(screen.getByText('1 answer is already saved on the server.')).toBeInTheDocument();
    expect(screen.getByText('Submitting it records the paper with those answers.')).toBeInTheDocument();
    expect(screen.queryByText(/readiness/)).toBeNull();
  });

  it('a paper whose on-screen countdown reaches zero after it loaded is submitted at zero, as before, even with the marker', async () => {
    mockGetExamDetails.mockResolvedValue(paper(3595_000, 3600));
    open('/exam/7?timeUp=ask');
    await flush();
    expect(screen.getByText('Question: Question 1')).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(6_000); });
    await flush();
    expect(mockFinishExam).toHaveBeenCalledWith(7);
    expect(screen.queryByRole('heading', { name: 'Time ran out on this paper' })).toBeNull();
  });

  it('without the marker, an out-of-time paper is submitted on open, as before', async () => {
    mockGetExamDetails.mockResolvedValue(paper(2 * 3600_000, 3600, { time_up: true }));
    open('/exam/7');
    await flush();
    expect(mockFinishExam).toHaveBeenCalledWith(7);
    expect(screen.queryByRole('heading', { name: 'Time ran out on this paper' })).toBeNull();
  });

  it("without the marker, a server time_up with the browser's time left changes nothing", async () => {
    mockGetExamDetails.mockResolvedValue(paper(30_000, 3600, { time_up: true }));
    open('/exam/7');
    await flush();
    expect(screen.getByText('Question: Question 1')).toBeInTheDocument();
    expect(screen.getByText('Timer')).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    expect(mockFinishExam).not.toHaveBeenCalled();
  });

  it('a timed paper with no recorded start opens with no clock and is never timed out here', async () => {
    // Pick up here lists such a paper (an old or imported row); the server gives it no
    // deadline, so the page must not run a countdown of its own and submit it.
    mockGetExamDetails.mockResolvedValue(paper(0, 3600, { start_time: null }));
    open('/exam/7?timeUp=ask');
    await flush();
    expect(screen.getByText('Question: Question 1')).toBeInTheDocument();
    expect(screen.queryByText('Timer')).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(2 * 3600_000); });
    await flush();
    expect(mockFinishExam).not.toHaveBeenCalled();
    expect(screen.queryByRole('heading', { name: 'Time ran out on this paper' })).toBeNull();
  });

  it('an untimed practice paper with the marker opens as usual', async () => {
    mockGetExamDetails.mockResolvedValue({ ...makeExamDetail(), id: 7 });
    open('/exam/7?timeUp=ask');
    await flush();
    expect(screen.getByText('Question: Question 1')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Time ran out on this paper' })).toBeNull();
  });

  it('a paper opened in a Domain with no prep can be answered and finished', async () => {
    prep.value = withActive({
      provided: true, context: { kind: 'domain', id: 50 }, selected: null, selectedId: null, prepState: 'none',
    });
    mockGetExamDetails.mockResolvedValue(paper(60_000, 3600));
    open('/exam/7');
    await flush();
    fireEvent.click(screen.getByText('Select Option A'));
    await act(async () => { await vi.advanceTimersByTimeAsync(600); });
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, submit' }));
    await flush();
    expect(mockSaveExamAnswer).toHaveBeenCalled();
    for (const call of mockSaveExamAnswer.mock.calls) {
      expect(call[0]).toBe(7);
      expect(JSON.stringify(call)).not.toMatch(/subject_id|learning_domain_id|prep/);
    }
    expect(mockFinishExam.mock.calls).toEqual([[7]]);
    expect(screen.getByTestId('where').textContent).toBe('/exam-review/7');
  });
});
