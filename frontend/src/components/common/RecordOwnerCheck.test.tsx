// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { RecordOwnerCheck, type RecordOwner } from './RecordOwnerCheck';
import { ASSOCIATE, NAV_PREPARATIONS, PROFESSIONAL } from '../../test/navFixtures';
import type { Subject } from '../../types/subject';

const openPreparation = vi.fn();
let mockPrep: Record<string, unknown>;
vi.mock('../../context/PreparationContext', () => ({ usePreparation: () => mockPrep }));

/**
 * Phase 2, Task 2: a page about one record (a mock review, a preparation's overview) is shown only
 * under the record's own preparation. One test per row of the plan's render table; T is Associate.
 */
/** The nav fixtures as the Subject records a page holds. */
const s = (x: unknown) => x as Subject;
const show = (owner: RecordOwner) => render(
  <MemoryRouter initialEntries={['/exam-review/9?prep=8']}>
    <RecordOwnerCheck what="mock review" owner={owner}><p data-testid="record">the record</p></RecordOwnerCheck>
  </MemoryRouter>,
);
const recordShown = () => screen.queryByTestId('record') !== null;

beforeEach(() => {
  openPreparation.mockReset();
  mockPrep = { selectedId: 8, preparations: NAV_PREPARATIONS, openPreparation, context: { kind: 'domain', id: 2 } };
});

describe('RecordOwnerCheck', () => {
  it('while the owner is unknown, shows nothing of the record', () => {
    show(undefined);
    expect(recordShown()).toBe(false);
    expect(screen.getByText(/Checking whose mock review this is/)).toBeInTheDocument();
  });

  it('a record of no preparation shows, and says so', () => {
    show(null);
    expect(recordShown()).toBe(true);
    expect(screen.getByText('This mock review belongs to no preparation.')).toBeInTheDocument();
  });

  it("a record of an archived preparation isn't shown, and says so", () => {
    // An archived preparation isn't among the live ones the provider lists.
    mockPrep = { ...mockPrep, preparations: NAV_PREPARATIONS.filter((p) => p.id !== ASSOCIATE.id) };
    show(s({ ...ASSOCIATE, is_archived: true }));
    expect(recordShown()).toBe(false);
    expect(screen.getByText('This mock review belongs to Associate, which is archived.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'My Preparations' })).toBeInTheDocument();
  });

  it("a record whose preparation can't be read isn't shown, and can be retried", async () => {
    const retry = vi.fn();
    render(
      <MemoryRouter initialEntries={['/exam-review/9?prep=8']}>
        <RecordOwnerCheck what="mock review" owner="unavailable" onRetry={retry}><p data-testid="record">the record</p></RecordOwnerCheck>
      </MemoryRouter>,
    );
    expect(recordShown()).toBe(false);
    expect(screen.getByText('Whose mock review this is could not be read.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(retry).toHaveBeenCalled();
  });

  it('a record of the active preparation shows', () => {
    show(s(PROFESSIONAL));
    expect(recordShown()).toBe(true);
  });

  it('a record of another preparation names it, and opens it there through openPreparation', async () => {
    show(s(ASSOCIATE));
    expect(recordShown()).toBe(false);
    expect(screen.getByText('This mock review belongs to Associate.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Open it there' }));
    expect(openPreparation).toHaveBeenCalledWith(ASSOCIATE.id, '/exam-review/9?prep=8');
  });

  // Phase 2 minor P2-4 / S1: in the same Domain, "Open it there" keeps the page, so nothing else
  // moves focus; the button goes, and focus would fall to the page. It goes to the page's heading.
  it('after Open it there in the same Domain, focus goes to the page heading, not the page', async () => {
    const page = (owner: RecordOwner) => (
      <MemoryRouter initialEntries={['/exam-review/9?prep=8']}>
        <main id="main-content">
          <RecordOwnerCheck what="mock review" owner={owner}><h1>Mock review</h1></RecordOwnerCheck>
        </main>
      </MemoryRouter>
    );
    const { rerender } = render(page(s(ASSOCIATE)));
    await userEvent.click(screen.getByRole('button', { name: 'Open it there' }));
    // The provider now has Associate open: the record is shown.
    mockPrep = { ...mockPrep, selectedId: ASSOCIATE.id };
    rerender(page(s(ASSOCIATE)));
    const heading = screen.getByRole('heading', { name: 'Mock review' });
    await vi.waitFor(() => expect(heading).toHaveFocus());
    expect(heading).toHaveAttribute('tabindex', '-1');
  });

  it('a record of a preparation, with none open, names it', () => {
    mockPrep = { ...mockPrep, selectedId: null };
    show(s(ASSOCIATE));
    expect(recordShown()).toBe(false);
    expect(screen.getByText('This mock review belongs to Associate.')).toBeInTheDocument();
  });
});
