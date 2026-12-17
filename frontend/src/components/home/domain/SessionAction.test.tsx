// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SessionAction } from './SessionAction';

const getExamDetails = vi.fn();
const finishExam = vi.fn();
vi.mock('../../../services/api', () => ({
  getExamDetails: (...a: unknown[]) => getExamDetails(...a),
  finishExam: (...a: unknown[]) => finishExam(...a),
}));
const navigate = vi.fn();
vi.mock('react-router-dom', async (orig) => ({ ...(await orig<typeof import('react-router-dom')>()), useNavigate: () => navigate }));

const naive = (ms: number) => new Date(ms).toISOString().replace('Z', '').slice(0, 19);
const detail = (over: Record<string, unknown>) => ({
  id: 7, title: 'Mock 7', status: 'in_progress', time_allowed_seconds: 3600, start_time: naive(Date.now() - 60_000),
  time_up: false, seconds_remaining: 3540, ...over,
});

function setup(over: Partial<React.ComponentProps<typeof SessionAction>> = {}) {
  const props = {
    sessionId: 7, title: 'Mock 7', href: '/exam/7?timeUp=ask', label: 'Continue', timed: true, timedOut: false,
    lineId: 'line-7', onExpired: vi.fn(), onSubmitted: vi.fn(), announce: vi.fn(), ...over,
  };
  render(
    <MemoryRouter>
      <p id="line-7" tabIndex={-1}>Mock 7 line</p>
      <SessionAction {...props} />
    </MemoryRouter>,
  );
  return props;
}

beforeEach(() => { getExamDetails.mockReset(); finishExam.mockReset(); navigate.mockReset(); });

describe('SessionAction', () => {
  it("an untimed session's Continue navigates with no read", () => {
    setup({ timed: false, href: '/exam/7' });
    const link = screen.getByRole('link', { name: 'Continue' });
    expect(link).toHaveAttribute('href', '/exam/7');
    fireEvent.click(link);
    expect(navigate).toHaveBeenCalledWith('/exam/7');
    expect(getExamDetails).not.toHaveBeenCalled();
  });

  it('a timed session with time left is read first, then opened with timeUp=ask', async () => {
    getExamDetails.mockResolvedValue(detail({}));
    setup();
    fireEvent.click(screen.getByRole('link', { name: 'Continue' }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/exam/7?timeUp=ask'));
    expect(getExamDetails).toHaveBeenCalledWith(7);
  });

  it("a session the server says is out of time is not opened as Continue even though the browser's clock shows time left", async () => {
    getExamDetails.mockResolvedValue(detail({ time_up: true, start_time: naive(Date.now() - 10 * 60_000) }));
    const p = setup();
    fireEvent.click(screen.getByRole('link', { name: 'Continue' }));
    await waitFor(() => expect(p.onExpired).toHaveBeenCalledWith(7));
    expect(navigate).not.toHaveBeenCalled();
    expect(p.announce).toHaveBeenCalledWith('Time ran out on Mock 7. Nothing was submitted.');
  });

  it('a session that ran out between showing Continue and the click stays on Domain Home, turns timed out, announces it and submits nothing', async () => {
    getExamDetails.mockResolvedValue(detail({ start_time: naive(Date.now() - 2 * 3600_000) }));
    const p = setup();
    fireEvent.click(screen.getByRole('link', { name: 'Continue' }));
    await waitFor(() => expect(p.onExpired).toHaveBeenCalledWith(7));
    expect(navigate).not.toHaveBeenCalled();
    expect(p.announce).toHaveBeenCalledWith('Time ran out on Mock 7. Nothing was submitted.');
    await waitFor(() => expect(document.activeElement).toBe(document.getElementById('line-7')));
    expect(finishExam).not.toHaveBeenCalled();
  });

  it("a timed-out item's Submit saved answers is read first, then opens the runner with timeUp=ask", async () => {
    getExamDetails.mockResolvedValue(detail({ time_up: true }));
    setup({ label: 'Submit saved answers', timedOut: true });
    fireEvent.click(screen.getByRole('link', { name: 'Submit saved answers' }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/exam/7?timeUp=ask'));
    expect(getExamDetails).toHaveBeenCalledTimes(1);
  });

  it('a paper already submitted elsewhere is said so, removed on reload, and not opened', async () => {
    getExamDetails.mockResolvedValue(detail({ status: 'completed' }));
    const p = setup();
    fireEvent.click(screen.getByRole('link', { name: 'Continue' }));
    await waitFor(() => expect(p.onSubmitted).toHaveBeenCalledWith(7));
    expect(p.announce).toHaveBeenCalledWith('Mock 7 was already submitted.');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('a failed read opens nothing and offers Try again', async () => {
    getExamDetails.mockRejectedValueOnce(new Error('down')).mockResolvedValue(detail({}));
    setup();
    fireEvent.click(screen.getByRole('link', { name: 'Continue' }));
    expect(await screen.findByText("Couldn't check the time left on this paper.")).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/exam/7?timeUp=ask'));
  });

  it('a modified click is not intercepted', () => {
    setup();
    const event = fireEvent.click(screen.getByRole('link', { name: 'Continue' }), { ctrlKey: true });
    expect(event).toBe(true);
    expect(getExamDetails).not.toHaveBeenCalled();
  });

  it('shows Checking the time left… while it reads', async () => {
    let release: (v: unknown) => void = () => {};
    getExamDetails.mockReturnValue(new Promise((r) => { release = r; }));
    setup();
    fireEvent.click(screen.getByRole('link', { name: 'Continue' }));
    const busy = await screen.findByRole('link', { name: 'Checking the time left…' });
    expect(busy).toHaveAttribute('aria-busy', 'true');
    release(detail({}));
    await waitFor(() => expect(navigate).toHaveBeenCalled());
  });
});
