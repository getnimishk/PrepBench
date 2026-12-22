// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useExpiryTick } from './useExpiryTick';
import { session } from '../services/domainHome/fixtures';

const START = Date.parse('2026-12-17T12:00:00Z');
const naive = (ms: number) => new Date(ms).toISOString().replace('Z', '').slice(0, 19);

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(START); });
afterEach(() => { vi.useRealTimers(); });

describe('useExpiryTick', () => {
  it('arms one timer for the earliest deadline and moves now when it fires', () => {
    const a = session(4, { started_at: naive(START), time_allowed_seconds: 30 });
    const b = session(4, { started_at: naive(START), time_allowed_seconds: 90 });
    const { result } = renderHook(() => useExpiryTick([b, a]));
    expect(result.current).toBe(START);
    expect(vi.getTimerCount()).toBe(1);
    act(() => { vi.advanceTimersByTime(29_000); });
    expect(result.current).toBe(START);
    act(() => { vi.advanceTimersByTime(1_000); });
    expect(result.current).toBe(START + 30_000);
  });

  it('re-arms for the next deadline', () => {
    const a = session(4, { started_at: naive(START), time_allowed_seconds: 30 });
    const b = session(4, { started_at: naive(START), time_allowed_seconds: 90 });
    const { result } = renderHook(() => useExpiryTick([a, b]));
    act(() => { vi.advanceTimersByTime(30_000); });
    expect(vi.getTimerCount()).toBe(1);
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(result.current).toBe(START + 90_000);
    // Only the local midnight is left to wait for.
    expect(vi.getTimerCount()).toBe(1);
  });

  it('with no timed session left, waits only for the local midnight', () => {
    const out = session(4, { started_at: naive(START - 120_000), time_allowed_seconds: 60 });
    const untimed = session(4);
    renderHook(() => useExpiryTick([out, untimed]));
    expect(vi.getTimerCount()).toBe(1);
  });

  // Audit M8: "today" (a pass expiring, a sitting's date) moves at the learner's midnight.
  it("moves now at the learner's local midnight, with no deadline and no reload", () => {
    const late = new Date(2026, 11, 17, 23, 59, 30).getTime();
    const midnight = new Date(2026, 11, 18, 0, 0, 0).getTime();
    vi.setSystemTime(late);
    const { result } = renderHook(() => useExpiryTick([session(4)]));
    act(() => { vi.advanceTimersByTime(29_000); });
    expect(result.current).toBe(late);
    act(() => { vi.advanceTimersByTime(1_000); });
    expect(result.current).toBe(midnight);
  });

  // Audit M7: a deadline weeks away is past setTimeout's limit (about 24.8 days), which fires at once.
  it('a deadline weeks away does not move now early', () => {
    const longPaper = session(4, { started_at: naive(START), time_allowed_seconds: 40 * 86_400 });
    const { result } = renderHook(() => useExpiryTick([longPaper]));
    act(() => { vi.advanceTimersByTime(1_000); });
    expect(result.current).toBe(START);
  });

  it('clears its timer on unmount', () => {
    const a = session(4, { started_at: naive(START), time_allowed_seconds: 30 });
    const { unmount } = renderHook(() => useExpiryTick([a]));
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('returning to the page reads the clock again', () => {
    const a = session(4, { started_at: naive(START), time_allowed_seconds: 30 });
    const { result } = renderHook(() => useExpiryTick([a]));
    vi.setSystemTime(START + 45_000);
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(result.current).toBe(START + 45_000);
  });
});
