// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { InterviewSessionPage } from './InterviewSessionPage';

const mockGetSession = vi.fn();
const mockFinish = vi.fn();
vi.mock('../services/api', () => ({
  analyzeRecording: vi.fn(),
  finishInterviewSession: (...a: unknown[]) => mockFinish(...a),
  getInterviewSession: (...a: unknown[]) => mockGetSession(...a),
  getRecordingAudioUrl: (id: number) => `/api/v1/recordings/${id}/audio`,
}));

let mockPrep: { selectedId: number | null; context: { kind: 'track' | 'domain'; id: number } | null } = { selectedId: null, context: null };
vi.mock('../context/PreparationContext', () => ({ usePreparation: () => mockPrep }));

const ReportStub: React.FC = () => {
  const { pathname, search } = useLocation();
  return <div>Report at {pathname}{search}</div>;
};

/** A session whose one question already has an answer: the page offers to finish it. */
const answered = (over: Record<string, unknown> = {}) => ({
  id: 5, round_type: 'behavioral', round_label: 'Behavioral', category: null, thinking_seconds: 0,
  target_min_seconds: 90, target_max_seconds: 180, plan_prompt: '', listening_for: '', created_at: '', ended_at: null,
  questions: [{
    id: 3, question_text: 'Tell me about a mistake.', category: null, practice_count: 1,
    takes: [{ recording_id: 11, duration_seconds: 100, created_at: '', content_percent: null, delivery_percent: null }],
  }],
  ...over,
});

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/interview-practice/sessions/5?prep=7']}>
      <Routes>
        <Route path="/interview-practice/sessions/:sessionId" element={<InterviewSessionPage />} />
        <Route path="/interview-practice/sessions/:sessionId/report" element={<ReportStub />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockPrep = { selectedId: 7, context: { kind: 'domain', id: 2 } };
  mockFinish.mockResolvedValue({});
});

describe('InterviewSessionPage', () => {
  // Navigation design, Phase 1: inside a Domain the report keeps the preparation the session was
  // for, so it reads the session as that preparation.
  it('inside a Domain, finishing opens the report with the preparation in the address', async () => {
    mockGetSession.mockResolvedValue(answered());
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Finish session' }));
    expect(await screen.findByText('Report at /interview-practice/sessions/5/report?prep=7')).toBeInTheDocument();
    expect(mockFinish).toHaveBeenCalledWith(5, 7);
  });

  it("inside a Domain, an ended session's report link keeps the preparation", async () => {
    mockGetSession.mockResolvedValue(answered({ ended_at: '2026-12-11T10:00:00' }));
    renderPage();
    expect(await screen.findByRole('link', { name: 'Session report' }))
      .toHaveAttribute('href', '/interview-practice/sessions/5/report?prep=7');
  });
});
