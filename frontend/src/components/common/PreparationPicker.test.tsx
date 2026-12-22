// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { PreparationProvider } from '../../context/PreparationContext';
import { PreparationPicker } from './PreparationPicker';
import { CONTEXT_KEY, NAV_DOMAINS, NAV_PREPARATIONS } from '../../test/navFixtures';

const mockGetSubjects = vi.fn();
const mockGetDomains = vi.fn();
vi.mock('../../services/api', () => ({
  getSubjects: (...a: unknown[]) => mockGetSubjects(...a),
  getLearningDomains: (...a: unknown[]) => mockGetDomains(...a),
}));

/** Where the router is, and Back, as a person presses it. */
const History: React.FC = () => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  return <><span data-testid="where">{pathname}</span><button type="button" onClick={() => navigate(-1)}>Back</button></>;
};

const renderPicker = (stored: string | null, at = '/') => {
  if (stored) localStorage.setItem(CONTEXT_KEY, stored);
  render(
    <MemoryRouter initialEntries={[at]}>
      <PreparationProvider><PreparationPicker /><History /></PreparationProvider>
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

  // Phase 2, Task 8 (Phase 1 minor 1): the picker lists what the resolver resolves.
  it('with the Domains unread, no preparation inside one is listed as standalone', async () => {
    mockGetDomains.mockRejectedValue(new Error('offline'));
    renderPicker('t:5');
    await userEvent.click(await screen.findByRole('button', { name: 'Working in: Agentic AI. Change where you work' }));
    const names = screen.getAllByRole('menuitem').map((item) => item.textContent ?? '');
    expect(names.some((n) => n.startsWith('Agentic AI'))).toBe(true);
    for (const member of ['Associate', 'Professional', 'Data Platform', 'CCDAK']) {
      expect(names.some((n) => n.startsWith(member)), member).toBe(false);
    }
  });

  // Phase 2 minor P2-1: a Domain's preparations missing from the list are explained, with a retry.
  it('with the Domains unread, it says why their preparations are missing, and Try again reads them', async () => {
    mockGetDomains.mockRejectedValueOnce(new Error('offline'));
    renderPicker('t:5');
    await userEvent.click(await screen.findByRole('button', { name: 'Working in: Agentic AI. Change where you work' }));
    expect(screen.getByText("Couldn't read your Domains, so this list may be missing some.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Try again' }));
    expect(mockGetDomains).toHaveBeenCalledTimes(2);
    await userEvent.click(await screen.findByRole('button', { name: 'Working in: Agentic AI. Change where you work' }));
    expect(await screen.findByRole('menuitem', { name: /^Databricks/ })).toBeInTheDocument();
    expect(screen.queryByText(/Couldn't read your Domains/)).toBeNull();
  });

  it('says nothing about the Domains when they were read', async () => {
    renderPicker('t:5');
    await userEvent.click(await screen.findByRole('button', { name: 'Working in: Agentic AI. Change where you work' }));
    expect(screen.queryByText(/Couldn't read your Domains/)).toBeNull();
  });

  // Phase 2, Task 8 (Phase 1 minor 2): one press of Back undoes it.
  it('All contexts at a glance adds one history entry', async () => {
    renderPicker('t:5', '/practice');
    await userEvent.click(await screen.findByRole('button', { name: 'Working in: Agentic AI. Change where you work' }));
    await userEvent.click(screen.getByRole('menuitem', { name: /All contexts at a glance/ }));
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/$/);
    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/practice');
  });
});
