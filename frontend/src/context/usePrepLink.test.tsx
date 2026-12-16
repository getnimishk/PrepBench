// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import React from 'react';
import { usePrepLink } from './usePrepLink';

let mockPrep: { provided?: boolean; selectedId: number | null; context: { kind: 'track' | 'domain'; id: number } | null; prepState?: string };
vi.mock('./PreparationContext', () => ({ usePreparation: () => mockPrep }));

const link = (to: string, prepId?: number | null, here = '/') => {
  const { result } = renderHook(() => usePrepLink(), {
    wrapper: ({ children }) => <MemoryRouter initialEntries={[here]}>{children}</MemoryRouter>,
  });
  return prepId === undefined ? result.current(to) : result.current(to, prepId);
};

describe('usePrepLink', () => {
  // Phase 2, Task 1 (D1): under a standalone header a link that names another preparation names it.
  it('under a standalone header, names another preparation and leaves its own plain', () => {
    mockPrep = { selectedId: 5, context: { kind: 'track', id: 5 }, prepState: 'ok' };
    expect(link('/learn', 7)).toBe('/learn?prep=7');
    expect(link('/learn', 5)).toBe('/learn');
    expect(link('/learn')).toBe('/learn');
  });

  // As the gate and the owner check do: outside a provider (a page's unit test), addresses as before.
  it('outside a provider, leaves every address as it is', () => {
    mockPrep = { provided: false, selectedId: null, context: null } as typeof mockPrep;
    expect(link('/subjects/1', 1)).toBe('/subjects/1');
    expect(link('/learn')).toBe('/learn');
  });

  it('an explicit null names no preparation, also while the address is checked', () => {
    mockPrep = { selectedId: null, context: { kind: 'domain', id: 2 }, prepState: 'resolving' };
    expect(link('/learn', null, '/x?prep=7')).toBe('/learn');
  });

  it('inside a Domain keeps the open preparation, beside what the address already says', () => {
    mockPrep = { selectedId: 7, context: { kind: 'domain', id: 2 } };
    expect(link('/roadmaps/3/topics/9')).toBe('/roadmaps/3/topics/9?prep=7');
    expect(link('/learn/guides/adf/incremental?roadmap=3&topic=9&preview=2'))
      .toBe('/learn/guides/adf/incremental?roadmap=3&topic=9&preview=2&prep=7');
    expect(link('/lab/adf/fault-tolerance?mode=bad-rows')).toBe('/lab/adf/fault-tolerance?mode=bad-rows&prep=7');
  });

  it('keeps the preparation the address names until it has been checked, and adds none of its own', () => {
    mockPrep = { selectedId: null, context: { kind: 'domain', id: 2 }, prepState: 'resolving' };
    expect(link('/settings', undefined, '/question-bank?prep=7')).toBe('/settings?prep=7');
    expect(link('/settings', undefined, '/question-bank')).toBe('/settings');
    expect(link('/settings', undefined, '/question-bank?prep=abc')).toBe('/settings');
    mockPrep = { ...mockPrep, prepState: 'unknown' };
    expect(link('/settings', undefined, '/question-bank?prep=7')).toBe('/settings');
  });

  it('a page about one preparation names that one, whichever is open', () => {
    mockPrep = { selectedId: null, context: { kind: 'domain', id: 2 } };
    expect(link('/learn', 8)).toBe('/learn?prep=8');
    expect(link('/learn')).toBe('/learn');
    mockPrep = { selectedId: 7, context: { kind: 'domain', id: 2 } };
    expect(link('/learn', 8)).toBe('/learn?prep=8');
  });

  it('a standalone preparation, or no context, leaves every address as it is', () => {
    mockPrep = { selectedId: 5, context: { kind: 'track', id: 5 } };
    expect(link('/roadmaps/3')).toBe('/roadmaps/3');
    expect(link('/learn', 5)).toBe('/learn');
    mockPrep = { selectedId: null, context: null };
    expect(link('/learn')).toBe('/learn');
  });
});
