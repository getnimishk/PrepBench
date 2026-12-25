// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { GuidePage } from './GuidePage';

const api = { getContentPack: vi.fn(), getChapterReads: vi.fn() };
import { withActive } from '../test/activeContext';
vi.mock('../services/api', () => ({
  getContentPack: (...a: any[]) => api.getContentPack(...a),
  getChapterReads: (...a: any[]) => api.getChapterReads(...a),
}));

let selected: any = null;
vi.mock('../context/PreparationContext', () => ({
  usePreparation: () => withActive(({ selected })),
}));

const PACK_V1 = {
  pack_id: 'adf', version: 1, title: 'Azure Data Factory', summary: 's',
  docs_url: 'https://example.test/adf', source_notes: 'n',
  chapters: [{ id: 'what-it-is', title: 'What it is', summary: 'sum', sources: '§1', blocks: [], practice_links: [] }],
  scenario_levels: [], diagnostic_questions: [],
};
const PACK_V2 = { ...PACK_V1, version: 2 };

const renderPage = (path = '/learn/guides/adf') => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes><Route path="/learn/guides/:packId" element={<GuidePage />} /></Routes>
  </MemoryRouter>,
);

beforeEach(() => {
  api.getContentPack.mockReset();
  api.getChapterReads.mockReset().mockResolvedValue([]);
  selected = null;
});

describe('GuidePage: version selection', () => {
  it('fetches the preparation-pinned version and shows no "not attached" note', async () => {
    selected = { id: 1, name: 'Audit Skill', content_packs: [{ pack_id: 'adf', pack_version: 1, latest_version: 2, title: 'Azure Data Factory' }] };
    api.getContentPack.mockResolvedValue(PACK_V1);

    renderPage();

    expect(await screen.findByRole('heading', { name: 'Azure Data Factory' })).toBeInTheDocument();
    expect(api.getContentPack).toHaveBeenCalledWith('adf', 1);
    expect(screen.queryByText(/Not attached/)).not.toBeInTheDocument();
  });

  it('fetches the latest version and says so when the preparation has no link', async () => {
    selected = { id: 1, name: 'Audit Skill', content_packs: [] };
    api.getContentPack.mockResolvedValue(PACK_V2);

    renderPage();

    expect(await screen.findByRole('heading', { name: 'Azure Data Factory' })).toBeInTheDocument();
    expect(api.getContentPack).toHaveBeenCalledWith('adf', undefined);
    expect(await screen.findByText(/Not attached to Audit Skill/)).toBeInTheDocument();
  });

  it('fetches the latest version and says so when no preparation is selected', async () => {
    selected = null;
    api.getContentPack.mockResolvedValue(PACK_V2);

    renderPage();

    expect(await screen.findByText(/No preparation selected/)).toBeInTheDocument();
  });
});

describe('GuidePage: source, read marks and preview (Domains spec §6.2, decisions 20 and 21)', () => {
  const reading = (extra: Record<string, unknown> = {}) => ({
    id: 1, name: 'Audit Skill',
    content_packs: [{ pack_id: 'adf', pack_version: 1, latest_version: 2, title: 'Azure Data Factory', ...extra }],
  });

  it('names where the version comes from', async () => {
    selected = reading({ source: 'domain', domain_name: 'Azure', domain_version: 1 });
    api.getContentPack.mockResolvedValue(PACK_V1);
    renderPage();
    expect(await screen.findByText('Version: from Azure · v1')).toBeInTheDocument();
  });

  it('marks the chapters read here, in the version read here', async () => {
    selected = reading();
    api.getContentPack.mockResolvedValue(PACK_V1);
    api.getChapterReads.mockResolvedValue([{ pack_id: 'adf', pack_version: 1, chapter_id: 'what-it-is', read_at: '2026-12-09T10:00:00' }]);
    renderPage();
    expect(await screen.findByText('Read here')).toBeInTheDocument();
    expect(api.getChapterReads).toHaveBeenCalledWith(1, 'adf', 1);
  });

  it('previews another version read-only: no marks are read, and chapter links stay in the preview', async () => {
    selected = reading();
    api.getContentPack.mockResolvedValue(PACK_V2);
    renderPage('/learn/guides/adf?preview=2');
    expect(await screen.findByText(/Preview of version 2, read-only/)).toBeInTheDocument();
    expect(api.getContentPack).toHaveBeenCalledWith('adf', 2);
    expect(screen.getByRole('link', { name: /Read chapter 1/ })).toHaveAttribute('href', '/learn/guides/adf/what-it-is?preview=2');
    expect(screen.getByRole('link', { name: 'Back to version 1' })).toHaveAttribute('href', '/learn/guides/adf');
    await waitFor(() => expect(api.getContentPack).toHaveBeenCalled());
    expect(api.getChapterReads).not.toHaveBeenCalled();
  });

  it('treats a preview of the version already read as reading it', async () => {
    selected = reading();
    api.getContentPack.mockResolvedValue(PACK_V1);
    renderPage('/learn/guides/adf?preview=1');
    expect(await screen.findByText('Version: v1')).toBeInTheDocument();
    expect(screen.queryByText(/Preview of version/)).not.toBeInTheDocument();
  });

  it('applies only the latest marks answer when the preparation changes', async () => {
    let releaseOld: (v: unknown) => void = () => {};
    api.getChapterReads
      .mockImplementationOnce(() => new Promise((r) => { releaseOld = r; }))
      .mockResolvedValueOnce([]);
    api.getContentPack.mockResolvedValue(PACK_V1);
    selected = reading();
    const view = renderPage();
    await screen.findByRole('heading', { name: 'Azure Data Factory' });
    selected = { ...reading(), id: 2, name: 'Other Skill' };
    view.rerender(
      <MemoryRouter initialEntries={['/learn/guides/adf']}>
        <Routes><Route path="/learn/guides/:packId" element={<GuidePage />} /></Routes>
      </MemoryRouter>,
    );
    await waitFor(() => expect(api.getChapterReads).toHaveBeenCalledWith(2, 'adf', 1));
    releaseOld([{ pack_id: 'adf', pack_version: 1, chapter_id: 'what-it-is', read_at: '2026-12-09T10:00:00' }]);
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByText('Read here')).not.toBeInTheDocument();
  });
});

describe('GuidePage: chapter groups', () => {
  const chapter = (id: string) => ({ id, title: `Title ${id}`, summary: 's', sources: '§1', blocks: [], practice_links: [] });
  const GROUPED = {
    ...PACK_V1,
    chapters: ['a', 'b', 'c', 'd'].map(chapter),
    chapter_groups: [
      { title: 'Phase 1 · Introduction', about: 'The basics', chapters: ['a', 'b'] },
      { title: 'Phase 2 · Foundations', about: 'Next', chapters: ['c'] },
    ],
  };

  it('lists chapters under their group, numbered through the guide, and the rest under "More chapters"', async () => {
    api.getContentPack.mockResolvedValue(GROUPED);
    renderPage();
    const intro = await screen.findByRole('region', { name: 'Phase 1 · Introduction' });
    expect(within(intro).getAllByRole('link').map((l) => l.getAttribute('aria-label')))
      .toEqual(['Read chapter 1: Title a', 'Read chapter 2: Title b']);
    expect(within(screen.getByRole('region', { name: 'Phase 2 · Foundations' })).getByRole('link', { name: 'Read chapter 3: Title c' })).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'More chapters' })).getByRole('link', { name: 'Read chapter 4: Title d' })).toBeInTheDocument();
  });

  it('shows one list for a guide with no groups, and no "More chapters"', async () => {
    api.getContentPack.mockResolvedValue({ ...GROUPED, chapter_groups: [] });
    renderPage();
    expect(within(await screen.findByRole('region', { name: '4 chapters' })).getAllByRole('link')).toHaveLength(4);
    expect(screen.queryByText('More chapters')).not.toBeInTheDocument();
  });
});
