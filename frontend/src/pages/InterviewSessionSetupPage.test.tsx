// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { InterviewSessionSetupPage } from './InterviewSessionSetupPage';

const mockCreate = vi.fn();
vi.mock('../services/api', () => ({
  createInterviewSession: (...a: unknown[]) => mockCreate(...a),
  getInterviewQuestionCategories: () => Promise.resolve([]),
  getInterviewRoundTypes: () => Promise.resolve([
    { value: 'behavioral', label: 'Behavioral', target_min_seconds: 90, target_max_seconds: 180, thinking_seconds: 45 },
  ]),
  planInterviewSession: () => Promise.resolve([
    { id: 3, question_text: 'Tell me about a mistake.', category: 'Accountability', practice_count: 0 },
  ]),
}));

let mockPrep: { selectedId: number | null; context: { kind: 'track' | 'domain'; id: number } | null } = { selectedId: null, context: null };
vi.mock('../context/PreparationContext', () => ({ usePreparation: () => mockPrep }));

const SessionStub: React.FC = () => {
  const { pathname, search } = useLocation();
  return <div>Session at {pathname}{search}</div>;
};

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/interview-practice/setup']}>
      <Routes>
        <Route path="/interview-practice/setup" element={<InterviewSessionSetupPage />} />
        <Route path="/interview-practice/sessions/:sessionId" element={<SessionStub />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockPrep = { selectedId: null, context: null };
  mockCreate.mockResolvedValue({ id: 5 });
});

describe('InterviewSessionSetupPage', () => {
  // Navigation design, Phase 1: the session runs in a focus layout that resolves its preparation
  // from the address, so inside a Domain starting one keeps the preparation it was set up for.
  it('inside a Domain, starting a session keeps the preparation in the address', async () => {
    mockPrep = { selectedId: 7, context: { kind: 'domain', id: 2 } };
    renderPage();
    await screen.findByText('Tell me about a mistake.');
    await userEvent.click(screen.getByRole('button', { name: 'Start session' }));
    expect(await screen.findByText('Session at /interview-practice/sessions/5?prep=7')).toBeInTheDocument();
    expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ subject_id: 7 }));
  });

  it('a standalone preparation starts the session at its plain address', async () => {
    mockPrep = { selectedId: 5, context: { kind: 'track', id: 5 } };
    renderPage();
    const start = await screen.findByRole('button', { name: 'Start session' });
    await screen.findByText('Tell me about a mistake.');
    await userEvent.click(start);
    expect(await screen.findByText('Session at /interview-practice/sessions/5')).toBeInTheDocument();
  });
});
