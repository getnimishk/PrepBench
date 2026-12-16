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

  // Phase 2, Task 3: every notification opens the preparation it is about, under any header.
  const TRIGGERS: [string, string, string][] = [
    ['Review', '/review', '/review'],
    ['Start review', '/practice/spaced', '/practice/spaced'],
    ['Review the mock', '/exam-review/41', '/exam-review/41'],
    ['Take a mock', '/exam-setup?kind=mock&subject=8', '/exam-setup?kind=mock'],
    ['Open Question Bank', '/question-bank', '/question-bank'],
    ['Edit plan', '/roadmaps/3/edit', '/roadmaps/3/edit'],
  ];
  const HEADERS: [string, typeof mockPrep, (plain: string) => string][] = [
    ['a Domain holding it', { selectedId: 7, context: { kind: 'domain', id: 2 } }, (p) => `${p}${p.includes('?') ? '&' : '?'}prep=8`],
    ['a Domain without it', { selectedId: null, context: { kind: 'domain', id: 3 } }, (p) => `${p}${p.includes('?') ? '&' : '?'}prep=8`],
    ['its own standalone header', { selectedId: 8, context: { kind: 'track', id: 8 } }, (p) => p],
    ['another standalone header', { selectedId: 5, context: { kind: 'track', id: 5 } }, (p) => `${p}${p.includes('?') ? '&' : '?'}prep=8`],
    ['no header', { selectedId: null, context: null }, (p) => `${p}${p.includes('?') ? '&' : '?'}prep=8`],
  ];
  for (const [where, header, expected] of HEADERS) {
    it(`under ${where}, every notification opens its own preparation's page`, async () => {
      mockPrep = header;
      mockNotifications.mockResolvedValue(TRIGGERS.map(([label, path], i) => notification({ id: `n${i}`, action_label: label, action_path: path })));
      renderPage();
      for (const [label, , plain] of TRIGGERS) expect(await href(label), `${where}: ${label}`).toBe(expected(plain));
    });
  }
});
