// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { GuideChapterPage } from './GuideChapterPage';
import { GuideFigurePage } from './GuideFigurePage';

const api = vi.hoisted(() => ({ getContentPack: vi.fn(), getRoadmap: vi.fn(), getChapterReads: vi.fn() }));
vi.mock('../services/api', async (original) => ({ ...(await original<typeof import('../services/api')>()), ...api }));

const SCENE = {
  id: 'cluster', layout: 'l', title: 'A small cluster',
  fallback: { src: '/assets/x.svg', alt: 'The flat cluster' }, sources: '§1', data: {}, captions: {},
  cameras: [{ key: 'whole', label: 'Overview' }], parts: [{ id: 'b1', name: 'Broker 1', text: 'Leads P0.' }],
  steps: [{ title: 'First', body: 'Body one.', sources: '§1', camera: 'whole' }],
};
const PACK = {
  pack_id: 'kafka', version: 3, title: 'Kafka', docs_url: 'https://example.test', scenario_levels: [],
  chapters: [{
    id: 'intro', title: 'Introduction', summary: 'S.', practice_links: [],
    blocks: [
      { heading: 'Why', md: 'Text.', table: null },
      { heading: 'Parts', md: `Before.\n\n\`\`\`scene\n${JSON.stringify(SCENE)}\n\`\`\`\n\nAfter.`, table: null },
    ],
  }],
};

const Where = () => { const l = useLocation(); return <div data-testid="where">{l.pathname + l.search + l.hash}</div>; };
const open = (path: string) => render(
  <MemoryRouter initialEntries={[path]}>
    <Where />
    <Routes>
      <Route path="/learn/guides/:packId/:chapterId" element={<GuideChapterPage />} />
      <Route path="/learn/guides/:packId/:chapterId/figures/:sceneId" element={<GuideFigurePage />} />
    </Routes>
  </MemoryRouter>,
);

const scrolled = vi.fn();
beforeEach(() => {
  scrolled.mockReset();
  Element.prototype.scrollIntoView = function scroll(this: Element) { scrolled(this.id); };
  api.getContentPack.mockReset().mockResolvedValue(PACK);
  api.getRoadmap.mockReset().mockRejectedValue(new Error('none'));
  api.getChapterReads.mockReset().mockResolvedValue([]);
});

describe('a guide figure on its own page', () => {
  it('is a card in the chapter, opens on its page, and leads back to its section', async () => {
    open('/learn/guides/kafka/intro?preview=3');
    const link = await screen.findByRole('link', { name: 'Open the figure' });
    expect(screen.getByText('Before.')).toBeInTheDocument();
    expect(screen.getByText('After.')).toBeInTheDocument();
    expect(screen.queryByText('Body one.')).toBeNull();

    await userEvent.click(link);
    expect(await screen.findByRole('heading', { level: 1, name: 'A small cluster' })).toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent('/learn/guides/kafka/intro/figures/cluster?preview=3');
    expect(screen.getByRole('heading', { name: 'First' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('link', { name: 'Back to chapter 1' }));
    expect(await screen.findByRole('link', { name: 'Open the figure' })).toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent('/learn/guides/kafka/intro?preview=3#block-1');
    await waitFor(() => expect(scrolled).toHaveBeenCalledWith('block-1'));
  });

  it('keeps the roadmap topic on the way back', async () => {
    open('/learn/guides/kafka/intro/figures/cluster?roadmap=7&topic=11');
    expect(await screen.findByRole('link', { name: 'Back to chapter 1' }))
      .toHaveAttribute('href', '/learn/guides/kafka/intro?roadmap=7&topic=11#block-1');
  });

  it('says so when the version read has no such figure', async () => {
    open('/learn/guides/kafka/intro/figures/other');
    expect(await screen.findByRole('heading', { name: 'Figure not found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to chapter 1' })).toHaveAttribute('href', '/learn/guides/kafka/intro');
  });
});
