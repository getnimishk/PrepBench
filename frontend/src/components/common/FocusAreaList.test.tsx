// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { FocusAreaList } from './FocusAreaList';
import { headerEntries } from '../../context/resolvePreparation';
import { NAV_DOMAINS, NAV_PREPARATIONS } from '../../test/navFixtures';
import type { LearningDomain, Subject } from '../../types/subject';

const PREPS = NAV_PREPARATIONS as unknown as Subject[];
const DOMAINS = NAV_DOMAINS as unknown as LearningDomain[];

const selectContext = vi.fn();
const read = { domains: NAV_DOMAINS as unknown[], domainsRead: true };
vi.mock('../../context/PreparationContext', () => ({
  usePreparation: () => ({ preparations: NAV_PREPARATIONS, ...read, selectContext }),
}));

describe('FocusAreaList', () => {
  it('offers Domains, then standalone preparations, never one inside a Domain', () => {
    expect(headerEntries(PREPS, DOMAINS)).toEqual([
      { ref: { kind: 'domain', id: 2 }, name: 'Databricks' },
      { ref: { kind: 'domain', id: 3 }, name: 'Apache Kafka' },
      { ref: { kind: 'track', id: 5 }, name: 'Agentic AI' },
    ]);
    render(<MemoryRouter><FocusAreaList /></MemoryRouter>);
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Databricks', 'Apache Kafka', 'Agentic AI']);
    expect(screen.queryByRole('button', { name: 'Associate' })).toBeNull();
  });

  it('with the Domains unread, a preparation that names one is still not offered alone', () => {
    expect(headerEntries(PREPS, null)).toEqual([{ ref: { kind: 'track', id: 5 }, name: 'Agentic AI' }]);
  });

  it('choosing an entry calls selectContext with its ref', async () => {
    render(<MemoryRouter><FocusAreaList /></MemoryRouter>);
    await userEvent.click(screen.getByRole('button', { name: 'Agentic AI' }));
    expect(selectContext).toHaveBeenCalledWith({ kind: 'track', id: 5 });
  });

  // Phase 2, Task 8 (Phase 1 minor 1): the list offers what the resolver resolves.
  it('with the Domains unread, no preparation inside one is offered alone', () => {
    Object.assign(read, { domains: [], domainsRead: false });
    try {
      render(<MemoryRouter><FocusAreaList /></MemoryRouter>);
      expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Agentic AI']);
    } finally {
      Object.assign(read, { domains: NAV_DOMAINS, domainsRead: true });
    }
  });
});
