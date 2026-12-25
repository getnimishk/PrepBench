// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import v2 from '../../../backend/app/content/packs/kafka/v2.json';
import v3 from '../../../backend/app/content/packs/kafka/v3.json';
import { withActive } from '../test/activeContext';
import { GuideChapterPage } from './GuideChapterPage';
import { GuidePage } from './GuidePage';
import { KafkaHandsOnLabPage } from './HandsOnLabPage';
import { KafkaLabPage } from './KafkaLabPage';
import { LearningLabPage } from './LearningLabPage';

const api = vi.hoisted(() => ({ getContentPack: vi.fn(), getChapterReads: vi.fn(), getLearningAttempts: vi.fn() }));
vi.mock('../services/api', async (original) => ({ ...(await original<typeof import('../services/api')>()), ...api }));
const preparation = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock('../context/PreparationContext', () => ({ usePreparation: () => withActive(preparation.value) }));

const use = (pack: string, version: number) => {
  preparation.value = {
    loading: false,
    selected: {
      id: 40, name: 'Mine', slug: 'mine', kind: 'skill', question_count: 0,
      content_packs: [{ pack_id: pack, pack_version: version, latest_version: version, title: pack, chapter_count: 9, written_scenario_count: 2 }],
    },
  };
};
const open = (path: string) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/lab" element={<LearningLabPage />} />
      <Route path="/lab/kafka" element={<KafkaLabPage />} />
      <Route path="/lab/kafka/hands-on/:labId" element={<KafkaHandsOnLabPage />} />
      <Route path="/learn/guides/:packId" element={<GuidePage />} />
      <Route path="/learn/guides/:packId/:chapterId" element={<GuideChapterPage />} />
    </Routes>
  </MemoryRouter>,
);
beforeEach(() => {
  use('kafka', 3);
  api.getContentPack.mockReset().mockImplementation(async (_: string, version?: number) => {
    const pack = version === 2 ? v2 : v3;
    // The server adds each chapter's practice links; the file has none.
    return { ...pack, chapters: pack.chapters.map((c) => ({ ...c, practice_links: [] })) };
  });
  api.getChapterReads.mockReset().mockResolvedValue([]);
  api.getLearningAttempts.mockReset().mockResolvedValue([]);
});

describe('practice lives in the Learning Lab, reading in the guide', () => {
  it('keeps the guide to its phases and chapters', async () => {
    open('/learn/guides/kafka');
    const phase1 = await screen.findByRole('region', { name: 'Phase 1 · Introduction' });
    expect(within(phase1).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([
      'event-streaming-fundamentals', 'kafka-introduction', 'kafka-core-concepts', 'kafka-architecture-overview', 'first-cluster',
    ].map((id) => `/learn/guides/kafka/${id}`));
    expect(document.querySelector('a[href*="/lab/"], a[href*="/scenarios/"]')).toBeNull();
  });

  it('lists the experiments and the hands-on labs in the Kafka Lab, each with its phase and chapter', async () => {
    open('/lab/kafka');
    const labs = await screen.findByRole('list', { name: 'Hands-on labs' });
    expect(within(labs).getAllByRole('link').map((a) => a.getAttribute('href')))
      .toEqual(['/lab/kafka/hands-on/predict-the-lag', '/lab/kafka/hands-on/share-the-work']);
    expect(within(labs).getAllByText(/Phase 1 · Introduction\. After chapter 5: Local Install & First Cluster/)).toHaveLength(2);
    const experiments = screen.getByRole('list', { name: 'Experiments' });
    expect(within(experiments).getByText(/Phase 1 · Introduction\. Guide: Kafka Core Concepts and Terminology/)).toBeInTheDocument();
    // Four go with no chapter of this version, so they name none.
    expect(within(experiments).getAllByText(/^Roadmap topics/)).toHaveLength(4);
  });

  it('has no hands-on section for a version without labs', async () => {
    use('kafka', 2);
    open('/lab/kafka');
    await screen.findByText(/Guide: Topics, partitions and offsets · The consumer/);
    expect(screen.queryByRole('list', { name: 'Hands-on labs' })).toBeNull();
  });

  it('links a chapter to its own labs', async () => {
    open('/learn/guides/kafka/first-cluster');
    expect(await screen.findByRole('link', { name: 'Predict the Lag' })).toHaveAttribute('href', '/lab/kafka/hands-on/predict-the-lag');
  });

  it('shows a lab, says who runs it, and leads on to the next one, its chapter and the Kafka Lab', async () => {
    open('/lab/kafka/hands-on/predict-the-lag');
    expect(await screen.findByRole('heading', { level: 1, name: 'Lab 1 · Predict the Lag' })).toBeInTheDocument();
    expect(screen.getByText(/PrepBench doesn't run or record anything/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Next lab: Share the Work' })).toHaveAttribute('href', '/lab/kafka/hands-on/share-the-work');
    expect(screen.getByRole('link', { name: 'Re-read chapter 5' })).toHaveAttribute('href', '/learn/guides/kafka/first-cluster');
    expect(screen.getByRole('link', { name: 'Back to the Kafka Lab' })).toHaveAttribute('href', '/lab/kafka');
  });

  it('keeps expected results and answers closed until asked, and closed again on the next lab', async () => {
    const user = userEvent.setup();
    open('/lab/kafka/hands-on/predict-the-lag');
    expect(await screen.findAllByRole('button', { name: /^Show: / })).toHaveLength(4);
    expect(screen.queryByText(/still has a total lag of 4/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Show: Step 5: What you should see' }));
    expect(screen.getByText(/still has a total lag of 4/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Show: Answers' }));
    expect(screen.getByRole('button', { name: 'Hide: Answers' })).toHaveAttribute('aria-expanded', 'true');
    await user.click(screen.getByRole('link', { name: 'Next lab: Share the Work' }));
    expect(await screen.findByRole('button', { name: 'Show: Answers' })).toBeInTheDocument();
    expect(screen.queryByText(/Three of them sit idle/)).toBeNull();
  });

  it('says so when the version has no such lab, and when the preparation has no Kafka guide', async () => {
    const { unmount } = open('/lab/kafka/hands-on/none');
    expect(await screen.findByRole('heading', { name: 'Lab not found' })).toBeInTheDocument();
    unmount();
    use('adf', 3);
    open('/lab/kafka/hands-on/predict-the-lag');
    expect(screen.getByText(/has no Apache Kafka guide attached/)).toBeInTheDocument();
  });
});

describe('the Learning Lab shows the labs of what the learner is working in', () => {
  const cards = () => screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);

  it('Kafka: its scenarios and its lab, never Agile Metrics', () => {
    open('/lab');
    expect(cards()).toEqual(['Scenarios', 'Kafka Lab']);
  });

  it('ADF: its scenarios and its lab', () => {
    use('adf', 3);
    open('/lab');
    expect(cards()).toEqual(['Scenarios', 'ADF Behaviour Lab']);
  });
});
