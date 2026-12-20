// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { PreparationNewPage, packMatchingName } from './PreparationNewPage';
import type { ContentPackSummary } from '../types/contentPack';

const PACKS: ContentPackSummary[] = [
  { pack_id: 'adf', latest_version: 1, title: 'Azure Data Factory', summary: 's', chapter_count: 21, scenario_count: 18, written_scenario_count: 4 },
  { pack_id: 'adls', latest_version: 1, title: 'Azure Data Lake Storage Gen2', summary: 's', chapter_count: 11, scenario_count: 0, written_scenario_count: 0 },
];

describe('packMatchingName', () => {
  it('matches a pack whose title the typed name contains', () => {
    expect(packMatchingName(PACKS, 'Azure Data Factory')?.pack_id).toBe('adf');
  });

  it('matches case-insensitively either direction', () => {
    expect(packMatchingName(PACKS, 'adf')?.pack_id).toBe('adf');
    expect(packMatchingName(PACKS, 'my azure data lake storage gen2 prep')?.pack_id).toBe('adls');
  });

  it('preselects nothing for an unrelated name', () => {
    expect(packMatchingName(PACKS, 'Apache Kafka')).toBeNull();
  });

  it('preselects nothing for an empty name', () => {
    expect(packMatchingName(PACKS, '   ')).toBeNull();
  });
});

const api = {
  createSubject: vi.fn(), getContentPacks: vi.fn(), attachContentPack: vi.fn(),
};
vi.mock('../services/api', () => ({
  createSubject: (...a: any[]) => api.createSubject(...a),
  getContentPacks: (...a: any[]) => api.getContentPacks(...a),
  attachContentPack: (...a: any[]) => api.attachContentPack(...a),
}));

const selectCreatedPreparation = vi.fn();
/** Where the learner worked before creating one. */
let mockHeader: Record<string, unknown> = {};
const refresh = vi.fn();
vi.mock('../context/PreparationContext', () => ({
  usePreparation: () => ({ selectCreatedPreparation, refresh, ...mockHeader }),
}));

const renderPage = () => render(<MemoryRouter><PreparationNewPage /></MemoryRouter>);

beforeEach(() => {
  api.createSubject.mockReset().mockResolvedValue({ id: 7, name: 'Azure Data Factory' });
  api.getContentPacks.mockReset().mockResolvedValue(PACKS);
  api.attachContentPack.mockReset().mockResolvedValue({});
  refresh.mockReset().mockResolvedValue(undefined);
  selectCreatedPreparation.mockReset();
});

describe('PreparationNewPage: the pack-choice step', () => {
  it('preselects the matching pack once the learner names the skill after it', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByText('An open-ended capability'));
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Azure Data Factory');

    const adfRadio = await screen.findByRole('radio', { name: /Azure Data Factory/ });
    expect(adfRadio).toBeChecked();
  });

  it('leaves "Start empty" selected for a name that matches no pack', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByText('An open-ended capability'));
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Apache Kafka');

    expect(await screen.findByRole('radio', { name: 'Start empty' })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Azure Data Factory/ })).not.toBeChecked();
  });

  it('attaches the chosen pack after creating the preparation', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByText('An open-ended capability'));
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Azure Data Factory');
    await screen.findByRole('radio', { name: /Azure Data Factory/, checked: true } as any);

    await user.click(screen.getByRole('button', { name: /Create preparation/ }));

    expect(api.createSubject).toHaveBeenCalledWith(expect.objectContaining({ kind: 'skill' }));
    expect(api.attachContentPack).toHaveBeenCalledWith(7, 'adf');
    // The new preparation becomes where the learner works, after the list is refreshed.
    await waitFor(() => expect(selectCreatedPreparation).toHaveBeenCalledWith(7));
    expect(refresh.mock.invocationCallOrder[0]).toBeLessThan(selectCreatedPreparation.mock.invocationCallOrder[0]);
  });
});

// The new preparation is the header now: an address still naming the old one would be another's.
it('after creating one from inside a Domain, the address names no preparation', async () => {
  mockHeader = { selectedId: 7, context: { kind: 'domain', id: 2 } };
  try {
    const Where = () => { const l = useLocation(); return <output data-testid="where">{l.pathname + l.search}</output>; };
    render(<MemoryRouter initialEntries={['/preparations/new?prep=7']}><PreparationNewPage /><Where /></MemoryRouter>);
    const user = userEvent.setup();
    await user.click(screen.getByText('An open-ended capability'));
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Something new');
    await user.click(screen.getByRole('button', { name: /Create preparation/ }));
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/preparations'));
  } finally {
    mockHeader = {};
  }
});

describe('PreparationNewPage: a job you want', () => {
  it('offers a third kind, a role from a job description, and opens its own flow', async () => {
    const { Routes, Route } = await import('react-router-dom');
    const user = userEvent.setup({ delay: null });
    render(
      <MemoryRouter initialEntries={['/preparations/new']}>
        <Routes>
          <Route path="/preparations/new" element={<PreparationNewPage />} />
          <Route path="/preparations/roles/new" element={<p>The role flow</p>} />
        </Routes>
      </MemoryRouter>,
    );
    await user.click(screen.getByRole('button', { name: /A job you want/ }));
    expect(await screen.findByText('The role flow')).toBeInTheDocument();
  });
});
