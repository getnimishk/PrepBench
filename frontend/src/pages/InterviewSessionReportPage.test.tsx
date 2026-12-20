// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { InterviewSessionReportPage } from './InterviewSessionReportPage';

const mockReport = vi.fn();
vi.mock('../services/api', () => ({
  getInterviewSessionReport: (...a: unknown[]) => mockReport(...a),
}));

let mockPrep: { selectedId: number | null; context: { kind: 'track' | 'domain'; id: number } | null } = { selectedId: null, context: null };
vi.mock('../context/PreparationContext', () => ({ usePreparation: () => mockPrep }));

const REPORT = {
  session: {
    id: 5, round_type: 'behavioral', round_label: 'Behavioral', category: null, thinking_seconds: 0,
    target_min_seconds: 90, target_max_seconds: 180, plan_prompt: '', listening_for: '', created_at: '', ended_at: '',
    questions: [{
      id: 3, question_text: 'Tell me about a mistake.', category: null, practice_count: 1,
      takes: [{ recording_id: 11, duration_seconds: 100, created_at: '', analysis_status: 'not_analyzed' }],
    }],
  },
  total_questions: 1, answered: 1, analysed: 0, spoken_seconds: 100,
  content_percent: null, delivery_percent: null, weakest_category: null, not_graded_reason: null,
};

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/interview-practice/sessions/5/report?prep=7']}>
      <Routes>
        <Route path="/interview-practice/sessions/:sessionId/report" element={<InterviewSessionReportPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockReport.mockResolvedValue(REPORT);
});

describe('InterviewSessionReportPage', () => {
  // Navigation design, Phase 1: inside a Domain the report's ways back into the rounds keep the
  // preparation it was read as.
  it('inside a Domain, its interview links keep the preparation', async () => {
    mockPrep = { selectedId: 7, context: { kind: 'domain', id: 2 } };
    renderPage();
    expect(await screen.findByRole('link', { name: '← Interview practice' })).toHaveAttribute('href', '/interview-practice?prep=7');
    expect(screen.getByRole('link', { name: 'Another Behavioral round' }))
      .toHaveAttribute('href', '/interview-practice/setup?round=behavioral&prep=7');
    expect(mockReport).toHaveBeenCalledWith(5, 7);
  });

  it('a standalone preparation keeps the plain addresses', async () => {
    mockPrep = { selectedId: 5, context: { kind: 'track', id: 5 } };
    renderPage();
    expect(await screen.findByRole('link', { name: '← Interview practice' })).toHaveAttribute('href', '/interview-practice');
  });
});
