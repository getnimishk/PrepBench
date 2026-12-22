// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { DailyGoals } from './DailyGoals';
import type { DailyGoals as DailyGoalsData } from '../../types/subject';

let mockPrep: Record<string, unknown>;
vi.mock('../../context/PreparationContext', () => ({ usePreparation: () => mockPrep }));

const Where = () => { const l = useLocation(); return <output data-testid="where">{l.pathname + l.search}</output>; };
const goals = (subjectId: number): DailyGoalsData => ({
  certification: {
    subject_id: subjectId, subject_name: 'Professional', target: 10, done: 0, remaining: 10, due_for_review: 3,
    queued_beyond_today: 0, daily_cap: 10, state: 'not_started', weakest_area: 'Streaming',
  },
  interview: { done: 0, target: 1, state: 'not_started' } as unknown as DailyGoalsData['interview'],
});
const show = (subjectId: number) => render(
  <MemoryRouter initialEntries={['/?prep=7']}>
    <Routes><Route path="/" element={<DailyGoals goals={goals(subjectId)} />} /><Route path="*" element={<Where />} /></Routes>
  </MemoryRouter>,
);

// Phase 2, Task 5: the goal's own preparation, never the open one's when they differ.
describe('DailyGoals: where its buttons go', () => {
  it('a goal for another certification names that one', async () => {
    mockPrep = { provided: true, selectedId: 7, context: { kind: 'domain', id: 2 }, prepState: 'ok' };
    show(8);
    await userEvent.click(screen.getByRole('button', { name: 'Mock exam' }));
    expect(screen.getByTestId('where').textContent).toBe('/exam-setup?kind=mock&prep=8');
  });

  // Phase 2 minor P2-12: the review button too, so the queue opened is the goal's.
  it("a goal for another certification opens that one's review", async () => {
    mockPrep = { provided: true, selectedId: 7, context: { kind: 'domain', id: 2 }, prepState: 'ok' };
    show(8);
    await userEvent.click(screen.getByRole('button', { name: /review$/ }));
    expect(screen.getByTestId('where').textContent).toBe('/review?start=1&prep=8');
  });

  it("the open preparation's goal keeps it inside a Domain, review included", async () => {
    mockPrep = { provided: true, selectedId: 7, context: { kind: 'domain', id: 2 }, prepState: 'ok' };
    show(7);
    await userEvent.click(screen.getByRole('button', { name: /^Practise Streaming/ }));
    expect(screen.getByTestId('where').textContent).toBe('/exam-setup?kind=drill&domain=Streaming&prep=7');
  });

  it('standalone, its own goal leaves addresses plain', async () => {
    mockPrep = { provided: true, selectedId: 7, context: { kind: 'track', id: 7 }, prepState: 'ok' };
    show(7);
    await userEvent.click(screen.getByRole('button', { name: /review$/ }));
    expect(screen.getByTestId('where').textContent).toBe('/review?start=1');
  });
});
