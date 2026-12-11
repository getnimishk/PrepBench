// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { PreparationProvider } from '../../context/PreparationContext';
import { PreparationPicker } from './PreparationPicker';
import { CONTEXT_KEY, NAV_DOMAINS, NAV_PREPARATIONS } from '../../test/navFixtures';

const mockGetSubjects = vi.fn();
const mockGetDomains = vi.fn();
vi.mock('../../services/api', () => ({
  getSubjects: (...a: unknown[]) => mockGetSubjects(...a),
  getLearningDomains: (...a: unknown[]) => mockGetDomains(...a),
}));

const renderPicker = (stored: string | null) => {
  if (stored) localStorage.setItem(CONTEXT_KEY, stored);
  render(
    <MemoryRouter initialEntries={['/']}>
      <PreparationProvider><PreparationPicker /></PreparationProvider>
    </MemoryRouter>,
  );
};

beforeEach(() => {
  localStorage.clear();
  mockGetSubjects.mockReset().mockResolvedValue(NAV_PREPARATIONS);
  mockGetDomains.mockReset().mockResolvedValue(NAV_DOMAINS);
});

// Navigation design, Phase 1: the header chooses where you work -- a Domain or a standalone
// preparation. A preparation inside a Domain is opened from its Domain, never from here.
describe('PreparationPicker', () => {
  it('lists Domains and standalone preparations, never one inside a Domain', async () => {
    renderPicker('d:2');
    await userEvent.click(await screen.findByRole('button', { name: 'Working in: Databricks. Change where you work' }));
    const names = screen.getAllByRole('menuitem').map((item) => item.textContent ?? '');
    for (const listed of ['Databricks', 'Apache Kafka', 'Agentic AI']) {
      expect(names.some((n) => n.startsWith(listed))).toBe(true);
    }
    for (const member of ['Associate', 'Professional', 'Data Platform', 'CCDAK']) {
      expect(names.some((n) => n.startsWith(member))).toBe(false);
    }
  });

  it('is named for where you work', async () => {
    renderPicker('d:2');
    expect(await screen.findByRole('button', { name: 'Working in: Databricks. Change where you work' })).toBeInTheDocument();
  });
});
