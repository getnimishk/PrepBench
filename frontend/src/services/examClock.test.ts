// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { remainingSeconds } from './examClock';

describe('remainingSeconds', () => {
  afterEach(() => vi.useRealTimers());

  it('remainingSeconds reads the time it is given, and without one reads the clock as before', () => {
    const start = '2026-12-17T10:00:00';
    const startMs = Date.parse('2026-12-17T10:00:00Z');
    expect(remainingSeconds(start, 600, startMs + 100_000)).toBe(500);
    expect(remainingSeconds(start, 600, startMs + 600_000)).toBe(0);
    expect(remainingSeconds(start, null, startMs)).toBeUndefined();

    vi.useFakeTimers();
    vi.setSystemTime(startMs + 30_000);
    expect(remainingSeconds(start, 600)).toBe(570);
  });
});
