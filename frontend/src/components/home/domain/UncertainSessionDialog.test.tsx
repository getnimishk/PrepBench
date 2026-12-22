// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { UncertainSessionButton } from './UncertainSessionDialog';

const api = { getExamDetails: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn() };
vi.mock('../../../services/api', () => ({
  getExamDetails: (...a: unknown[]) => api.getExamDetails(...a),
  default: { post: (...a: unknown[]) => api.post(...a), put: (...a: unknown[]) => api.put(...a), patch: (...a: unknown[]) => api.patch(...a) },
}));
const navigate = vi.fn();
vi.mock('react-router-dom', async (orig) => ({ ...(await orig<typeof import('react-router-dom')>()), useNavigate: () => navigate }));

const naive = (ms: number) => new Date(ms).toISOString().replace('Z', '').slice(0, 19);
const LINE = "This paper names no preparation. It could be Associate's or Associate Copy's.";

function setup(timedOutLine: string | null = null, timed = true) {
  const props = {
    sessionId: 7, title: 'Mock 7', href: timed ? '/exam/7?timeUp=ask' : '/exam/7', timed, timedOut: timedOutLine !== null,
    ownersLine: LINE, timedOutLine, lineId: 'line-7', onExpired: vi.fn(), onSubmitted: vi.fn(), announce: vi.fn(),
  };
  render(<MemoryRouter><p id="line-7" tabIndex={-1}>line</p><UncertainSessionButton {...props} /></MemoryRouter>);
  return props;
}

beforeEach(() => { for (const f of Object.values(api)) f.mockReset(); navigate.mockReset(); });

describe('UncertainSessionDialog', () => {
  it("names every possible preparation and says it opens as no one's", () => {
    setup('Time ran out: opening it asks before it submits the 3 answers already saved on the server.');
    fireEvent.click(screen.getByRole('button', { name: 'Open…' }));
    const dialog = screen.getByRole('dialog', { name: 'Whose paper is this?' });
    expect(dialog).toHaveTextContent(LINE);
    expect(dialog).toHaveTextContent("PrepBench can't tell which preparation this paper belongs to. It opens as no one's, "
      + 'and nothing about whose it is changes. Readiness and the review queue already count it for each preparation named.');
    expect(dialog).toHaveTextContent('Time ran out: opening it asks before it submits the 3 answers already saved on the server.');
  });

  it('Open it revalidates, then opens /exam/<id> with no prep', async () => {
    api.getExamDetails.mockResolvedValue({
      id: 7, status: 'in_progress', time_allowed_seconds: 3600, start_time: naive(Date.now() - 60_000), time_up: false,
    });
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Open…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Open it' }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/exam/7?timeUp=ask'));
    expect(api.getExamDetails).toHaveBeenCalledWith(7);
    expect(navigate.mock.calls[0][0]).not.toContain('prep=');
  });

  // Audit M10: the dialog stayed open over a paper that turned out to be submitted already.
  it('a paper found already submitted closes the dialog and says so', async () => {
    api.getExamDetails.mockResolvedValue({ id: 7, status: 'completed', time_allowed_seconds: 3600, start_time: naive(Date.now()), time_up: false });
    const props = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Open…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Open it' }));
    await waitFor(() => expect(props.onSubmitted).toHaveBeenCalledWith(7));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(props.announce).toHaveBeenCalledWith('Mock 7 was already submitted.');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('Cancel opens nothing and returns focus to Open…', async () => {
    setup();
    const open = screen.getByRole('button', { name: 'Open…' });
    fireEvent.click(open);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(open));
    expect(navigate).not.toHaveBeenCalled();
  });

  it('nothing is written', async () => {
    api.getExamDetails.mockResolvedValue({ id: 7, status: 'in_progress', time_allowed_seconds: null, start_time: naive(Date.now()), time_up: false });
    setup(null, false);
    fireEvent.click(screen.getByRole('button', { name: 'Open…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Open it' }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/exam/7'));
    expect(api.post).not.toHaveBeenCalled();
    expect(api.put).not.toHaveBeenCalled();
    expect(api.patch).not.toHaveBeenCalled();
  });
});
