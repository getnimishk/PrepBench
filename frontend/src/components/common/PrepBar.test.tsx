// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { PreparationProvider, usePreparation } from '../../context/PreparationContext';
import { PrepBar } from './PrepBar';
import { CONTEXT_KEY, NAV_DOMAINS, NAV_PREPARATIONS } from '../../test/navFixtures';

const mockGetSubjects = vi.fn();
const mockGetDomains = vi.fn();
vi.mock('../../services/api', () => ({
  getSubjects: (...a: unknown[]) => mockGetSubjects(...a),
  getLearningDomains: (...a: unknown[]) => mockGetDomains(...a),
}));

const Probe: React.FC = () => {
  const { loading } = usePreparation();
  const location = useLocation();
  return (
    <>
      <span data-testid="loading">{String(loading)}</span>
      <span data-testid="address">{location.pathname + location.search}</span>
    </>
  );
};

const renderAt = async (path: string, stored: string | null, plain = false) => {
  if (stored) localStorage.setItem(CONTEXT_KEY, stored);
  render(
    <MemoryRouter initialEntries={[path]}>
      <PreparationProvider><PrepBar plain={plain} /><Probe /></PreparationProvider>
    </MemoryRouter>,
  );
  await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('false'));
};

beforeEach(() => {
  localStorage.clear();
  mockGetSubjects.mockReset().mockResolvedValue(NAV_PREPARATIONS);
  mockGetDomains.mockReset().mockResolvedValue(NAV_DOMAINS);
});

describe('PrepBar: the breadcrumb and the preparation switcher (navigation design §5.7)', () => {
  it('shows the Domain, the preparation and the page', async () => {
    await renderAt('/question-bank?prep=7', 'd:2');
    const bar = screen.getByRole('navigation', { name: 'Where you are' });
    expect(within(bar).getByRole('link', { name: 'Databricks' })).toHaveAttribute('href', '/');
    expect(within(bar).getByRole('button', { name: 'Switch preparation, current: Associate' })).toBeInTheDocument();
    expect(within(bar).getByText('Question Bank')).toHaveAttribute('aria-current', 'page');
  });

  it('is the Domain and the preparation on Preparation Home', async () => {
    await renderAt('/?prep=7', 'd:2');
    const bar = screen.getByRole('navigation', { name: 'Where you are' });
    expect(within(bar).getByRole('link', { name: 'Databricks' })).toBeInTheDocument();
    expect(within(bar).queryByText('Question Bank')).not.toBeInTheDocument();
    expect(within(bar).getAllByRole('listitem')).toHaveLength(2);
  });

  it('switching keeps the page when the other preparation has it, and never the header', async () => {
    const user = userEvent.setup();
    await renderAt('/question-bank?prep=7', 'd:2');
    await user.click(screen.getByRole('button', { name: 'Switch preparation, current: Associate' }));
    await user.click(screen.getByRole('menuitem', { name: /Professional/ }));
    expect(screen.getByTestId('address')).toHaveTextContent('/question-bank?prep=8');
    expect(localStorage.getItem(CONTEXT_KEY)).toBe('d:2');
  });

  it('switching to a preparation without the page opens its Home', async () => {
    const user = userEvent.setup();
    await renderAt('/question-bank?prep=7', 'd:2');
    await user.click(screen.getByRole('button', { name: 'Switch preparation, current: Associate' }));
    await user.click(screen.getByRole('menuitem', { name: /Data Platform/ }));
    expect(screen.getByTestId('address')).toHaveTextContent('/?prep=2');
  });

  it('lists only the Domain\'s live preparations', async () => {
    const user = userEvent.setup();
    await renderAt('/question-bank?prep=7', 'd:2');
    await user.click(screen.getByRole('button', { name: 'Switch preparation, current: Associate' }));
    const names = screen.getAllByRole('menuitem').map((item) => item.textContent);
    expect(names).toEqual([
      expect.stringContaining('Data Platform'),
      expect.stringContaining('Associate'),
      expect.stringContaining('Professional'),
    ]);
  });

  it('is the preparation and the page for a standalone preparation, with no switcher', async () => {
    await renderAt('/question-bank', 't:5');
    const bar = screen.getByRole('navigation', { name: 'Where you are' });
    expect(within(bar).getByText('Agentic AI')).toBeInTheDocument();
    expect(within(bar).getByText('Question Bank')).toHaveAttribute('aria-current', 'page');
    expect(within(bar).queryByRole('button')).not.toBeInTheDocument();
  });

  it('renders nothing on a standalone preparation\'s Home', async () => {
    await renderAt('/', 't:5');
    expect(screen.queryByRole('navigation', { name: 'Where you are' })).not.toBeInTheDocument();
  });

  // Navigation design, Phase 1: before the address is checked, the bar names nothing.
  it('shows nothing while the address is being checked', () => {
    mockGetSubjects.mockReturnValue(new Promise(() => {}));
    localStorage.setItem(CONTEXT_KEY, 'd:2');
    render(
      <MemoryRouter initialEntries={['/question-bank?prep=7']}>
        <PreparationProvider><PrepBar /></PreparationProvider>
      </MemoryRouter>,
    );
    expect(screen.queryByRole('navigation', { name: 'Where you are' })).not.toBeInTheDocument();
  });

  it('renders nothing in a Domain with no preparation open', async () => {
    await renderAt('/', 'd:2');
    expect(screen.queryByRole('navigation', { name: 'Where you are' })).not.toBeInTheDocument();
  });
});

// Phase 2, Task 7 (D3): in a focus page the bar says where you are, with nothing to leave by.
describe('PrepBar in a focus page', () => {
  it('names the Domain, the preparation and the page, and has nothing to click', async () => {
    await renderAt('/exam/9?prep=7', 'd:2', true);
    const bar = screen.getByRole('navigation', { name: 'Where you are' });
    expect(bar).toHaveTextContent('Databricks');
    expect(bar).toHaveTextContent('Associate');
    expect(bar).toHaveTextContent('Mock Exam');
    expect(within(bar).queryAllByRole('link')).toHaveLength(0);
    expect(within(bar).queryAllByRole('button')).toHaveLength(0);
  });

  it('standalone, names only the preparation and the page', async () => {
    await renderAt('/exam/9', 't:5', true);
    const bar = screen.getByRole('navigation', { name: 'Where you are' });
    expect(bar).toHaveTextContent('Agentic AI');
    expect(bar).toHaveTextContent('Mock Exam');
    expect(bar).not.toHaveTextContent('Databricks');
    expect(within(bar).queryAllByRole('link')).toHaveLength(0);
  });
});

// Domain navigation Phase 3 (D21): an unowned paper in a Domain names no preparation.
describe('PrepBar in a focus page with no preparation open', () => {
  it('in a Domain with no preparation open, the focus bar names no preparation', async () => {
    await renderAt('/exam/9', 'd:2', true);
    for (const p of NAV_PREPARATIONS) expect(document.body).not.toHaveTextContent(p.name);
  });
});
