// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { NotificationsPage } from './NotificationsPage';
import type { AppNotification } from '../types/system';

const mockNotifications = vi.fn();
vi.mock('../services/api', () => ({
  getNotifications: () => mockNotifications(),
  getSettings: () => Promise.resolve({}),
}));

let mockPrep: { selectedId: number | null; context: { kind: 'track' | 'domain'; id: number } | null };
vi.mock('../context/PreparationContext', () => ({ usePreparation: () => mockPrep }));

const notification = (over: Partial<AppNotification>): AppNotification => ({
  id: 'n1', trigger: 'mock_below_pass', severity: 'warning', title: 'A mock came in under its pass mark', detail: '60%',
  subject_id: 8, subject_name: 'Professional', count: null, action_label: 'Review the mock', action_path: '/exam-review/41', ...over,
});
const href = async (name: string) => (await screen.findByRole('link', { name })).getAttribute('href');
const renderPage = () => render(<MemoryRouter initialEntries={['/notifications']}><NotificationsPage /></MemoryRouter>);

beforeEach(() => { mockNotifications.mockReset(); });

describe('NotificationsPage: "Review the mock" (Domain navigation, Phase 1)', () => {
  it('in its Domain, opens the review as the preparation that sat it, whichever of them is open', async () => {
    mockNotifications.mockResolvedValue([notification({})]);
    for (const selectedId of [null, 7]) {
      mockPrep = { selectedId, context: { kind: 'domain', id: 2 } };
      const { unmount } = renderPage();
      expect(await href('Review the mock')).toBe('/exam-review/41?prep=8');
      unmount();
    }
  });

  it('keeps the plain address for a standalone preparation', async () => {
    mockNotifications.mockResolvedValue([notification({})]);
    mockPrep = { selectedId: 8, context: { kind: 'track', id: 8 } };
    renderPage();
    expect(await href('Review the mock')).toBe('/exam-review/41');
  });

  it('leaves "Edit plan" as it is: a gap kept for Phase 2 by the learner', async () => {
    mockNotifications.mockResolvedValue([notification({ trigger: 'roadmap_slipping', action_label: 'Edit plan', action_path: '/roadmaps/3/edit' })]);
    mockPrep = { selectedId: null, context: { kind: 'domain', id: 2 } };
    renderPage();
    expect(await href('Edit plan')).toBe('/roadmaps/3/edit');
  });
});
