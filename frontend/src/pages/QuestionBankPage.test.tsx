// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { QuestionBankPage } from './QuestionBankPage';
import { QUESTIONS_IMPORTED } from '../context/importLauncherContext';
import { Question } from '../types/question';
import { withActive } from '../test/activeContext';

// Off by default: the page then reads the provider's empty default, as before. A test that
// needs a resolved preparation, or a resolver state, sets it.
let mockPrep: Record<string, unknown> | null = null;
vi.mock('../context/PreparationContext', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../context/PreparationContext')>();
  return {
    ...actual,
    usePreparation: () => {
      const real = actual.usePreparation();
      return mockPrep ?? real;
    },
  };
});

const mockGetQuestions = vi.fn();
const mockDeleteQuestion = vi.fn();
const mockCreateQuestion = vi.fn();
const mockUpdateQuestion = vi.fn();
const mockClearAllQuestions = vi.fn();
const mockAutoRefineBatch = vi.fn();
const mockConfirmImportBatch = vi.fn();
const mockBulkDeleteQuestions = vi.fn();
const mockGetQuestionFilters = vi.fn();
const mockGetQuestion = vi.fn();
const mockGetQuestionBankSummary = vi.fn();
const mockGetSubject = vi.fn();

vi.mock('../services/api', () => ({
  getQuestions: (...args: any[]) => mockGetQuestions(...args),
  deleteQuestion: (...args: any[]) => mockDeleteQuestion(...args),
  createQuestion: (...args: any[]) => mockCreateQuestion(...args),
  updateQuestion: (...args: any[]) => mockUpdateQuestion(...args),
  clearAllQuestions: (...args: any[]) => mockClearAllQuestions(...args),
  autoRefineBatch: (...args: any[]) => mockAutoRefineBatch(...args),
  confirmImportBatch: (...args: any[]) => mockConfirmImportBatch(...args),
  bulkDeleteQuestions: (...args: any[]) => mockBulkDeleteQuestions(...args),
  getQuestionFilters: (...args: any[]) => mockGetQuestionFilters(...args),
  getQuestion: (...args: any[]) => mockGetQuestion(...args),
  getQuestionBankSummary: (...args: any[]) => mockGetQuestionBankSummary(...args),
  getSubject: (...args: any[]) => mockGetSubject(...args),
}));

// These child components have their own substantial UI (multi-field forms,
// file upload, research panels) that isn't what these tests target -- the
// bugs guarded against here live in QuestionBankPage's own orchestration
// (fetch params, refetch-after-mutation, bulk/clear confirmation flows), not
// in how a form field renders. Minimal fakes keep the page's own logic
// testable in isolation, matching the pattern used for QuestionView in
// ExamRunnerPage.test.tsx.
vi.mock('../components/question_bank/QuestionTable', () => ({
  QuestionTable: ({ questions, mode, selectedIds, onToggleSelect, onToggleSelectAll, onRowClick, onEdit, onDelete }: any) => (
    <div>
      <div>QuestionTable mode: {mode}</div>
      {mode === 'bank' && <button onClick={() => onToggleSelectAll?.()}>Toggle Select All</button>}
      {questions.map((q: Question) => (
        <div key={q.id}>
          <span role="button" onClick={() => onRowClick(q)}>{q.text}</span>
          {mode === 'bank' && (
            <input
              type="checkbox"
              aria-label={`select-${q.id}`}
              checked={selectedIds?.has(q.id) || false}
              onChange={() => onToggleSelect?.(q.id)}
            />
          )}
          <button onClick={() => onEdit(q)}>Edit: {q.text}</button>
          <button onClick={() => onDelete(q.id)}>Delete: {q.text}</button>
        </div>
      ))}
    </div>
  ),
}));

vi.mock('../components/question_bank/QuestionEditorModal', () => ({
  QuestionEditorModal: ({ open, question, onClose, onSave }: any) =>
    open ? (
      <div>
        <div>Editor Open: {question ? `Editing ${question.text}` : 'New Question'}</div>
        <button onClick={() => onSave({ text: question ? `${question.text} (edited)` : 'Brand New Question' })}>
          Save In Editor
        </button>
        <button onClick={onClose}>Cancel Editor</button>
      </div>
    ) : null,
}));

vi.mock('../components/question_bank/ImportModal', () => ({
  ImportModal: ({ open, onClose, onOpenAuditStudio }: any) =>
    open ? (
      <div>
        <div>Import Modal Open</div>
        <button onClick={onClose}>Close Import</button>
        {/* Simulates a real import validating a file and staging its parsed
            questions for review -- the one path through ImportModal that
            actually reaches QuestionBankPage's Audit Studio branch. A plain
            object literal (not a call out to makeQuestion) because vi.mock
            factories are hoisted above the rest of the module and can only
            safely reference identifiers prefixed with "mock". */}
        <button
          onClick={() =>
            onOpenAuditStudio?.([
              {
                id: 99,
                text: 'Staged Question From Import',
                question_type: 'single_choice',
                difficulty: 'medium',
                domain: 'Security',
                topic: 'IAM',
                certification: 'AWS SAA',
                tags: [],
                created_at: '',
                updated_at: '',
                is_reviewed: false,
                options: [{ id: 991, option_text: 'Option A', is_correct: true }],
              },
            ])
          }
        >
          Simulate Staged Import
        </button>
      </div>
    ) : null,
}));

vi.mock('../components/question_bank/QuestionDetailPanel', () => ({
  QuestionDetailPanel: ({ open, question, onToggleReviewed, onClose }: any) =>
    open && question ? (
      <div>
        <div>Detail Panel: {question.text}</div>
        <button onClick={() => onToggleReviewed?.(question)}>Toggle Reviewed</button>
        <button onClick={() => onClose?.()}>Close Detail</button>
      </div>
    ) : null,
}));

function makeQuestion(id: number, text: string): Question {
  return {
    id,
    text,
    question_type: 'single_choice',
    difficulty: 'medium',
    domain: 'Security',
    topic: 'IAM',
    certification: 'AWS SAA',
    tags: [],
    created_at: '',
    updated_at: '',
    is_reviewed: false,
    options: [
      { id: id * 10 + 1, option_text: 'Option A', is_correct: true },
      { id: id * 10 + 2, option_text: 'Option B', is_correct: false },
    ],
  };
}

/** The address the page is showing, so a test can see a parameter come and go. */
const Where: React.FC = () => {
  const location = useLocation();
  return <div data-testid="where">{location.pathname}{location.search}</div>;
};

const PSM = { id: 1, name: 'Professional Scrum Master I', slug: 'psm-i', kind: 'certification', question_count: 709 };

function renderPage(entry: string | { pathname: string; state: unknown } = '/question-bank') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/question-bank" element={<><QuestionBankPage /><Where /></>} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  mockPrep = null;
  vi.clearAllMocks();
  mockGetQuestionBankSummary.mockResolvedValue({
    subject_id: null, questions: 1, attempted: 0, never_attempted: 1, answers: 0, correct_answers: 0,
    correct_percentage: null, review_due: 0, missed_at_least_once: 0, flagged_reviewed: 0,
  });
  mockGetQuestionFilters.mockResolvedValue({
    certifications: ['AWS SAA'],
    domains: ['Security'],
    topics: ['IAM'],
    difficulties: ['easy', 'medium', 'hard'],
  });
});

describe('QuestionBankPage', () => {
  it('fetches and lists questions on mount with default pagination', async () => {
    mockGetQuestions.mockResolvedValue({ items: [makeQuestion(1, 'What is IAM?')], total: 1 });
    renderPage();

    await waitFor(() => expect(screen.getByText('What is IAM?')).toBeInTheDocument());
    expect(mockGetQuestions).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 0, limit: 25 })
    );
    expect(screen.getByText('1 of 1 questions')).toBeInTheDocument();
  });

  it('shows the answer to the latest request when an earlier one comes back after it', async () => {
    // The first list is held back; a newer request (a search) answers first. When
    // the first finally answers it must not replace the newer list -- that is how
    // another preparation's questions stayed on screen in the browser tests.
    let answerFirst!: (value: unknown) => void;
    mockGetQuestions
      .mockImplementationOnce(() => new Promise((resolve) => { answerFirst = resolve; }))
      .mockResolvedValue({ items: [makeQuestion(2, 'Latest answer')], total: 1 });
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByPlaceholderText(/search question text/i), 'IAM');
    await waitFor(() => expect(screen.getByText('Latest answer')).toBeInTheDocument());

    await act(async () => {
      answerFirst({ items: [makeQuestion(1, 'Stale answer')], total: 1 });
    });
    expect(screen.queryByText('Stale answer')).not.toBeInTheDocument();
    expect(screen.getByText('Latest answer')).toBeInTheDocument();
  });

  it('shows an empty state when no questions match the filters', async () => {
    mockGetQuestions.mockResolvedValue({ items: [], total: 0 });
    renderPage();
    await waitFor(() => expect(screen.getByText(/No questions match the current filters/i)).toBeInTheDocument());
  });

  it('shows a retry-able error state on fetch failure', async () => {
    const user = userEvent.setup();
    mockGetQuestions.mockRejectedValue(new Error('network error'));
    renderPage();

    await waitFor(() => expect(screen.getByText(/Could not load the Question Bank\..*Nothing was changed\./i)).toBeInTheDocument());

    mockGetQuestions.mockResolvedValue({ items: [makeQuestion(1, 'What is IAM?')], total: 1 });
    await user.click(screen.getByRole('button', { name: /retry/i }));

    await waitFor(() => expect(screen.getByText('What is IAM?')).toBeInTheDocument());
  });

  it('refetches with the selected domain filter', async () => {
    const user = userEvent.setup();
    mockGetQuestions.mockResolvedValue({ items: [makeQuestion(1, 'What is IAM?')], total: 1 });
    renderPage();
    await waitFor(() => expect(screen.getByText('What is IAM?')).toBeInTheDocument());

    mockGetQuestions.mockClear();
    await user.click(screen.getByRole('combobox', { name: 'Domain' }));
    await user.click(await screen.findByRole('option', { name: 'Security' }));

    await waitFor(() => {
      expect(mockGetQuestions).toHaveBeenCalledWith(expect.objectContaining({ domain: 'Security' }));
    });
  });

  it('creates a new question through the editor and refreshes the list', async () => {
    const user = userEvent.setup();
    mockGetQuestions.mockResolvedValue({ items: [makeQuestion(1, 'What is IAM?')], total: 1 });
    mockCreateQuestion.mockResolvedValue(makeQuestion(2, 'Brand New Question'));
    renderPage();
    await waitFor(() => expect(screen.getByText('What is IAM?')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: /create question/i }));
    await waitFor(() => expect(screen.getByText('Editor Open: New Question')).toBeInTheDocument());

    mockGetQuestions.mockResolvedValue({ items: [makeQuestion(1, 'What is IAM?'), makeQuestion(2, 'Brand New Question')], total: 2 });
    await user.click(screen.getByRole('button', { name: /save in editor/i }));

    await waitFor(() => expect(mockCreateQuestion).toHaveBeenCalledWith(expect.objectContaining({ text: 'Brand New Question' })));
    await waitFor(() => expect(screen.getByText('Brand New Question')).toBeInTheDocument());
    expect(screen.queryByText(/Editor Open/i)).not.toBeInTheDocument();
  });

  it('edits an existing question through the row Edit action and refreshes the list', async () => {
    const user = userEvent.setup();
    mockGetQuestions.mockResolvedValue({ items: [makeQuestion(1, 'What is IAM?')], total: 1 });
    mockUpdateQuestion.mockResolvedValue(makeQuestion(1, 'What is IAM? (edited)'));
    renderPage();
    await waitFor(() => expect(screen.getByText('What is IAM?')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Edit: What is IAM?' }));
    await waitFor(() => expect(screen.getByText('Editor Open: Editing What is IAM?')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: /save in editor/i }));

    await waitFor(() => {
      expect(mockUpdateQuestion).toHaveBeenCalledWith(1, expect.objectContaining({ text: 'What is IAM? (edited)' }));
    });
  });

  it('deletes a single question via the row Delete action and refreshes the list', async () => {
    const user = userEvent.setup();
    mockGetQuestions.mockResolvedValue({ items: [makeQuestion(1, 'What is IAM?')], total: 1 });
    mockDeleteQuestion.mockResolvedValue({});
    renderPage();
    await waitFor(() => expect(screen.getByText('What is IAM?')).toBeInTheDocument());

    mockGetQuestions.mockResolvedValue({ items: [], total: 0 });
    await user.click(screen.getByRole('button', { name: 'Delete: What is IAM?' }));

    await waitFor(() => expect(mockDeleteQuestion).toHaveBeenCalledWith(1));
    await waitFor(() => expect(screen.getByText(/No questions match the current filters/i)).toBeInTheDocument());
  });

  it('clears the entire question bank after confirmation', async () => {
    const user = userEvent.setup();
    mockGetQuestions.mockResolvedValue({ items: [makeQuestion(1, 'What is IAM?')], total: 1 });
    mockClearAllQuestions.mockResolvedValue({});
    renderPage();
    await waitFor(() => expect(screen.getByText('What is IAM?')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: /clear all/i }));
    await waitFor(() => expect(screen.getByText('Clear the Question Bank?')).toBeInTheDocument());

    mockGetQuestions.mockResolvedValue({ items: [], total: 0 });
    await user.click(screen.getByRole('button', { name: /yes, delete all/i }));

    await waitFor(() => expect(mockClearAllQuestions).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByText(/No questions match the current filters/i)).toBeInTheDocument());
  });

  it('bulk-deletes selected questions after confirmation', async () => {
    const user = userEvent.setup();
    mockGetQuestions.mockResolvedValue({
      items: [makeQuestion(1, 'What is IAM?'), makeQuestion(2, 'What is VPC?')],
      total: 2,
    });
    mockBulkDeleteQuestions.mockResolvedValue({});
    renderPage();
    await waitFor(() => expect(screen.getByText('What is IAM?')).toBeInTheDocument());

    await user.click(screen.getByLabelText('select-1'));
    await waitFor(() => expect(screen.getByText('1 selected')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: /delete selected/i }));
    await waitFor(() => expect(screen.getByText('Delete the selected questions?')).toBeInTheDocument());

    mockGetQuestions.mockResolvedValue({ items: [makeQuestion(2, 'What is VPC?')], total: 1 });
    await user.click(screen.getByRole('button', { name: /yes, delete selected/i }));

    await waitFor(() => expect(mockBulkDeleteQuestions).toHaveBeenCalledWith([1]));
  });

  it('opens the Bulk Import modal', async () => {
    const user = userEvent.setup();
    mockGetQuestions.mockResolvedValue({ items: [makeQuestion(1, 'What is IAM?')], total: 1 });
    renderPage();
    await waitFor(() => expect(screen.getByText('What is IAM?')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Import' }));
    await waitFor(() => expect(screen.getByText('Import Modal Open')).toBeInTheDocument());
  });

  it('opens the detail panel on row click and toggles reviewed status from it', async () => {
    const user = userEvent.setup();
    const question = makeQuestion(1, 'What is IAM?');
    mockGetQuestions.mockResolvedValue({ items: [question], total: 1 });
    mockUpdateQuestion.mockResolvedValue({ ...question, is_reviewed: true });
    renderPage();
    await waitFor(() => expect(screen.getByText('What is IAM?')).toBeInTheDocument());

    await user.click(screen.getByText('What is IAM?'));
    await waitFor(() => expect(screen.getByText('Detail Panel: What is IAM?')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: /toggle reviewed/i }));

    await waitFor(() => {
      expect(mockUpdateQuestion).toHaveBeenCalledWith(1, { is_reviewed: true });
    });
  });

  it('imports staged questions through the Audit Studio flow: auto-refine, then commit', async () => {
    const user = userEvent.setup();
    mockGetQuestions.mockResolvedValue({ items: [makeQuestion(1, 'What is IAM?')], total: 1 });
    mockAutoRefineBatch.mockResolvedValue([makeQuestion(99, 'Staged Question From Import (refined)')]);
    mockConfirmImportBatch.mockResolvedValue({});
    renderPage();
    await waitFor(() => expect(screen.getByText('What is IAM?')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Import' }));
    await waitFor(() => expect(screen.getByText('Import Modal Open')).toBeInTheDocument());

    // Simulates what a real import validate step does: hand staged questions
    // to onOpenAuditStudio. This is the only path that reaches
    // QuestionBankPage's staging/Audit Studio branch at all.
    await user.click(screen.getByRole('button', { name: /simulate staged import/i }));
    await waitFor(() => expect(screen.getByText(/Pre-import audit/i)).toBeInTheDocument());
    expect(screen.getByText('Staged Question From Import')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /auto-refine entire batch/i }));
    await waitFor(() => {
      expect(mockAutoRefineBatch).toHaveBeenCalledWith(
        expect.arrayContaining([expect.objectContaining({ id: 99, text: 'Staged Question From Import' })])
      );
    });
    await waitFor(() => expect(screen.getByText('Staged Question From Import (refined)')).toBeInTheDocument());

    mockGetQuestions.mockResolvedValue({
      items: [makeQuestion(1, 'What is IAM?'), makeQuestion(99, 'Staged Question From Import (refined)')],
      total: 2,
    });
    await user.click(screen.getByRole('button', { name: /approve & commit batch/i }));

    await waitFor(() => expect(mockConfirmImportBatch).toHaveBeenCalled());
    // Staging mode exits (back to the normal bank table) once committed.
    await waitFor(() => expect(screen.queryByText(/Pre-import audit/i)).not.toBeInTheDocument());
  });

  it('debounces the search field before refetching with the keyword', async () => {
    const user = userEvent.setup();
    mockGetQuestions.mockResolvedValue({ items: [makeQuestion(1, 'What is IAM?')], total: 1 });
    renderPage();
    await waitFor(() => expect(screen.getByText('What is IAM?')).toBeInTheDocument());

    mockGetQuestions.mockClear();
    await user.type(screen.getByPlaceholderText(/search question text/i), 'IAM');

    // Not fired immediately -- the 300ms debounce hasn't elapsed yet.
    expect(mockGetQuestions).not.toHaveBeenCalled();

    await waitFor(() => {
      expect(mockGetQuestions).toHaveBeenCalledWith(expect.objectContaining({ keyword: 'IAM' }));
    });
  });

  it('opens a linked question, and forgets the link once it is closed', async () => {
    mockGetQuestions.mockResolvedValue({ items: [], total: 0 });
    mockGetQuestion.mockResolvedValue(makeQuestion(42, 'Who owns the Sprint Backlog?'));
    renderPage('/question-bank?question=42');

    expect(await screen.findByText('Detail Panel: Who owns the Sprint Backlog?')).toBeInTheDocument();
    expect(mockGetQuestion).toHaveBeenCalledWith(42);
    expect(screen.getByTestId('where')).toHaveTextContent('/question-bank?question=42');

    await userEvent.setup().click(screen.getByRole('button', { name: 'Close Detail' }));

    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent(/^\/question-bank$/));
    expect(screen.queryByText('Detail Panel: Who owns the Sprint Backlog?')).not.toBeInTheDocument();
  });

  // Phase 2, Task 6: a stale or foreign link never opens another preparation's question under this one.
  it("doesn't open another preparation's question, and names whose it is", async () => {
    const B = { id: 8, name: 'Professional', is_archived: false };
    mockPrep = { provided: true, selectedId: 7, selected: { id: 7, name: 'Associate' }, context: { kind: 'domain', id: 2 },
      preparations: [{ id: 7, name: 'Associate' }, B], openPreparation: vi.fn(), loading: false, capabilities: {} } as never;
    try {
      mockGetQuestions.mockResolvedValue({ items: [], total: 0 });
      mockGetQuestion.mockResolvedValue({ ...makeQuestion(42, 'Whose question is this?'), subject_id: 8 });
      renderPage('/question-bank?question=42&prep=7');
      expect(await screen.findByText('This question belongs to Professional.')).toBeInTheDocument();
      expect(screen.queryByText('Detail Panel: Whose question is this?')).not.toBeInTheDocument();
    } finally {
      mockPrep = null;
    }
  });

  // Phase 2 minors P2-2 and P2-3: the notice follows the address, and an unread owner can be read again.
  it("the foreign question's notice goes when the address no longer names it", async () => {
    const B = { id: 8, name: 'Professional', is_archived: false };
    mockPrep = { provided: true, selectedId: 7, selected: { id: 7, name: 'Associate' }, context: { kind: 'domain', id: 2 },
      preparations: [{ id: 7, name: 'Associate' }, B], openPreparation: vi.fn(), loading: false, capabilities: {} } as never;
    const Drop: React.FC = () => { const navigate = useNavigate(); return <button type="button" onClick={() => navigate('/question-bank?prep=7')}>Drop</button>; };
    try {
      mockGetQuestions.mockResolvedValue({ items: [], total: 0 });
      mockGetQuestion.mockResolvedValue({ ...makeQuestion(42, 'Whose question is this?'), subject_id: 8 });
      render(
        <MemoryRouter initialEntries={['/question-bank?question=42&prep=7']}>
          <Routes><Route path="/question-bank" element={<><QuestionBankPage /><Drop /></>} /></Routes>
        </MemoryRouter>,
      );
      expect(await screen.findByText('This question belongs to Professional.')).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Drop' }));
      await waitFor(() => expect(screen.queryByText('This question belongs to Professional.')).toBeNull());
    } finally {
      mockPrep = null;
    }
  });

  // Review of the deferred fixes, M6: a provider refresh hands over a new list of the same preparations;
  // the notice for the same question stays on screen through it, never blinking out.
  it("the foreign question's notice stays through a refresh of the preparations list", async () => {
    const B = { id: 8, name: 'Professional', is_archived: false };
    const ctx = (list: unknown[]) => ({ provided: true, selectedId: 7, selected: { id: 7, name: 'Associate' }, context: { kind: 'domain', id: 2 },
      preparations: list, openPreparation: vi.fn(), loading: false, capabilities: {} }) as never;
    mockPrep = ctx([{ id: 7, name: 'Associate' }, B]);
    try {
      mockGetQuestions.mockResolvedValue({ items: [], total: 0 });
      mockGetQuestion.mockResolvedValue({ ...makeQuestion(42, 'Whose question is this?'), subject_id: 8 });
      const page = () => (
        <MemoryRouter initialEntries={['/question-bank?question=42&prep=7']}>
          <Routes><Route path="/question-bank" element={<QuestionBankPage />} /></Routes>
        </MemoryRouter>
      );
      const { rerender } = render(page());
      expect(await screen.findByText('This question belongs to Professional.')).toBeInTheDocument();
      mockPrep = ctx([{ id: 7, name: 'Associate' }, { ...B }]);
      rerender(page());
      expect(screen.getByText('This question belongs to Professional.')).toBeInTheDocument();
      await waitFor(() => expect(mockGetQuestion).toHaveBeenCalledTimes(2));
      expect(screen.getByText('This question belongs to Professional.')).toBeInTheDocument();
    } finally {
      mockPrep = null;
    }
  });

  it("an owner that couldn't be read offers Retry, which reads it again", async () => {
    mockPrep = { provided: true, selectedId: 7, selected: { id: 7, name: 'Associate' }, context: { kind: 'domain', id: 2 },
      preparations: [{ id: 7, name: 'Associate' }], openPreparation: vi.fn(), loading: false, capabilities: {} } as never;
    try {
      mockGetQuestions.mockResolvedValue({ items: [], total: 0 });
      mockGetQuestion.mockResolvedValue({ ...makeQuestion(42, 'Whose question is this?'), subject_id: 9 });
      mockGetSubject.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ id: 9, name: 'Old one', is_archived: true });
      renderPage('/question-bank?question=42&prep=7');
      expect(await screen.findByText('Whose question this is could not be read.')).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
      expect(await screen.findByText('This question belongs to Old one, which is archived.')).toBeInTheDocument();
      expect(mockGetSubject).toHaveBeenCalledTimes(2);
    } finally {
      mockPrep = null;
    }
  });

  it("opens with global search's keyword already applied, so its count and the bank's agree", async () => {
    mockGetQuestions.mockResolvedValue({ items: [makeQuestion(1, 'Who owns the Sprint Goal?')], total: 1 });
    renderPage('/question-bank?keyword=Sprint%20Goal');

    await waitFor(() => expect(mockGetQuestions).toHaveBeenCalledWith(expect.objectContaining({ keyword: 'Sprint Goal' })));
    expect(mockGetQuestions).not.toHaveBeenCalledWith(expect.objectContaining({ keyword: undefined }));
    expect(screen.getByPlaceholderText(/search question text/i)).toHaveValue('Sprint Goal');
  });

  it('reloads when questions are imported from the header or Settings', async () => {
    mockGetQuestions.mockResolvedValue({ items: [makeQuestion(1, 'What is IAM?')], total: 1 });
    renderPage();
    await waitFor(() => expect(screen.getByText('What is IAM?')).toBeInTheDocument());

    mockGetQuestions.mockResolvedValue({ items: [makeQuestion(1, 'What is IAM?'), makeQuestion(2, 'Imported just now')], total: 2 });
    act(() => { window.dispatchEvent(new Event(QUESTIONS_IMPORTED)); });

    expect(await screen.findByText('Imported just now')).toBeInTheDocument();
  });

  it('opens the audit studio with rows handed over by an import started elsewhere', async () => {
    mockGetQuestions.mockResolvedValue({ items: [], total: 0 });
    renderPage({ pathname: '/question-bank', state: { stagedQuestions: [makeQuestion(77, 'Handed over from the header')] } });

    expect(await screen.findByText(/Pre-import audit/i)).toBeInTheDocument();
    expect(screen.getByText('Handed over from the header')).toBeInTheDocument();
  });

  it('says so when a linked question cannot be opened', async () => {
    mockGetQuestions.mockResolvedValue({ items: [], total: 0 });
    mockGetQuestion.mockRejectedValue({ response: { status: 404, data: { detail: 'Question 42 not found' } } });
    renderPage('/question-bank?question=42');

    expect(await screen.findByText('Question 42 not found')).toBeInTheDocument();
  });

  // Navigation design §5.5: the provider turns `?subject=` into `?prep=` and resolves it;
  // the page reads only what the provider resolved.
  it('takes its preparation from the resolver, not the address', async () => {
    mockPrep = withActive({ preparations: [PSM], selected: PSM, selectedId: 1 });
    mockGetQuestions.mockResolvedValue({ items: [], total: 0 });
    renderPage('/question-bank?subject=4');

    await waitFor(() => expect(mockGetQuestions).toHaveBeenCalledWith(
      expect.objectContaining({ subject_id: 1 })
    ));
    expect(mockGetQuestions).not.toHaveBeenCalledWith(expect.objectContaining({ subject_id: 4 }));
    expect(mockGetQuestionBankSummary).toHaveBeenCalledWith(1);
  });

  // The loading, elsewhere, unknown and "Which preparation?" cases are PrepGate's now
  // (PrepGate.test.tsx): it decides before this page mounts.
  it('scopes to the resolved preparation id even when its record is not in the list', async () => {
    mockPrep = { ...withActive({ preparations: [], selected: null, selectedId: 7 }), provided: true, loading: false, prepState: 'ok' };
    mockGetQuestions.mockResolvedValue({ items: [], total: 0 });
    renderPage('/question-bank?prep=7');

    await waitFor(() => expect(mockGetQuestions).toHaveBeenCalledWith(expect.objectContaining({ subject_id: 7 })));
    expect(mockGetQuestions).not.toHaveBeenCalledWith(expect.objectContaining({ subject_id: undefined }));
  });
});
