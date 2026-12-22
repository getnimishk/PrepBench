// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, { useEffect, useSyncExternalStore } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { PrepGate } from './PrepGate';
import { UNASSIGNED_CAPABILITIES } from '../../services/capabilities';
import { AGENTIC, ASSOCIATE, CCDAK, DATABRICKS, KAFKA, NAV_DOMAINS, NAV_PREPARATIONS } from '../../test/navFixtures';

/**
 * Navigation design, Phase 1: one gate, in both layouts, decides before a page mounts whether it
 * can show it, and otherwise what to ask. A stateful mock provider, so a click can change it.
 */
type Prep = Record<string, unknown>;
let state: Prep = {};
const listeners = new Set<() => void>();
const setPrep = (patch: Prep) => { state = { ...state, ...patch }; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => listeners.delete(l); };
const useMockPreparation = () => useSyncExternalStore(subscribe, () => state);

vi.mock('../../context/PreparationContext', () => ({
  usePreparation: () => useMockPreparation(),
}));

const selectContext = vi.fn();
const refresh = vi.fn();

/** Databricks chosen in the header, no preparation open. */
const inDatabricks = (patch: Prep = {}): Prep => ({
  provided: true, loading: false, error: null, preparations: NAV_PREPARATIONS, domains: NAV_DOMAINS, domainsRead: true,
  selected: null, selectedId: null, context: { kind: 'domain', id: 2 }, domain: DATABRICKS,
  capabilities: UNASSIGNED_CAPABILITIES, prepState: 'none', elsewhere: null,
  selectContext, refresh, confirmElsewhere: vi.fn(),
  ...patch,
});
/** No working context at all. */
const nowhere = (patch: Prep = {}): Prep => inDatabricks({ context: null, domain: null, ...patch });

let mounts = 0;
const Probe: React.FC<{ heading?: string }> = ({ heading = 'The page' }) => {
  useEffect(() => { mounts += 1; }, []);
  return <h1>{heading}</h1>;
};

function renderGate(path: string, heading?: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <main id="main-content" tabIndex={-1}>
        <PrepGate><Probe heading={heading} /></PrepGate>
      </main>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  mounts = 0;
  selectContext.mockReset();
  refresh.mockReset();
  state = inDatabricks();
});

describe('PrepGate', () => {
  it('renders nothing of the page while resolving', () => {
    state = inDatabricks({ prepState: 'resolving', loading: true });
    renderGate('/question-bank?prep=7');
    expect(screen.getByText('Loading your preparations…')).toBeInTheDocument();
    expect(mounts).toBe(0);
  });

  // Moved from HomePage.phase3: nothing stored, the provider still loading -- never PSM I.
  it('reads nothing while the provider is still loading, on Home too', () => {
    state = nowhere({ prepState: 'resolving', loading: true });
    renderGate('/');
    expect(screen.getByText('Loading your preparations…')).toBeInTheDocument();
    expect(screen.queryByText(/Professional Scrum Master I/)).toBeNull();
    expect(mounts).toBe(0);
  });

  it('a failed first load offers Retry, never a prompt', async () => {
    state = nowhere({ prepState: 'resolving', error: 'Could not load your preparations: the server did not answer.' });
    renderGate('/question-bank?prep=7');
    expect(screen.getByText(/Could not load your preparations/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(refresh).toHaveBeenCalled();
    expect(screen.queryByText(/no longer exists/)).toBeNull();
    expect(mounts).toBe(0);
  });

  it('an address for a preparation elsewhere shows the prompt on any page, and the page never mounts', () => {
    for (const path of ['/learn?prep=4', '/question-bank?prep=4']) {
      state = inDatabricks({ prepState: 'elsewhere', elsewhere: { prep: CCDAK, domain: KAFKA, inDomain: true } });
      const view = renderGate(path);
      expect(screen.getByText('This page is for CCDAK, in Apache Kafka.')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Open it in Apache Kafka' })).toBeInTheDocument();
      expect(mounts).toBe(0);
      view.unmount();
    }
  });

  it("an unknown preparation with a working context offers that context's Home", () => {
    state = inDatabricks({ prepState: 'unknown' });
    renderGate('/question-bank?prep=999');
    expect(screen.getByText('This preparation no longer exists.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Databricks Home' })).toHaveAttribute('href', '/');
    expect(screen.queryByRole('button', { name: 'Apache Kafka' })).toBeNull();
    expect(mounts).toBe(0);
  });

  it('an archived preparation with no working context is named as archived, with the focus areas', () => {
    state = nowhere({ prepState: 'unknown', archivedPrep: { ...CCDAK, name: 'Old CCDAK', is_archived: true } });
    renderGate('/question-bank?prep=4');
    expect(screen.getByText('Old CCDAK is archived. Choose where you work.')).toBeInTheDocument();
    expect(screen.queryByText(/no longer exists/)).toBeNull();
    expect(mounts).toBe(0);
  });

  it('an unknown preparation with no working context offers the focus areas', async () => {
    state = nowhere({ prepState: 'unknown' });
    renderGate('/question-bank?prep=999');
    expect(screen.getByText('This preparation no longer exists. Choose where you work.')).toBeInTheDocument();
    const names = screen.getAllByRole('button').map((b) => b.textContent);
    expect(names).toEqual(['Databricks', 'Apache Kafka', 'Agentic AI']);
    await userEvent.click(screen.getByRole('button', { name: 'Apache Kafka' }));
    expect(selectContext).toHaveBeenCalledWith({ kind: 'domain', id: 3 });
    expect(mounts).toBe(0);
  });

  it('a Domain page that needs a preparation asks which one', () => {
    renderGate('/question-bank');
    expect(screen.getByRole('heading', { name: 'Which preparation?' })).toBeInTheDocument();
    const links = screen.getAllByRole('link').map((l) => [l.textContent, l.getAttribute('href')]);
    expect(links).toEqual([['Associate', '/question-bank?prep=7'], ['Professional', '/question-bank?prep=8']]);
    expect(mounts).toBe(0);
  });

  it('a Domain where no preparation has the page says so', () => {
    const AGENTS = { ...DATABRICKS, id: 9, name: 'Agents', tracks: [{ id: AGENTIC.id, name: AGENTIC.name, kind: 'skill', is_archived: false }] };
    state = inDatabricks({ context: { kind: 'domain', id: 9 }, domain: AGENTS, domains: [...NAV_DOMAINS, AGENTS] });
    renderGate('/exam-setup');
    expect(screen.getByText('No preparation in Agents has this page.')).toBeInTheDocument();
    expect(mounts).toBe(0);
  });

  it('a preparation page with no working context offers the focus areas', () => {
    state = nowhere();
    renderGate('/review');
    expect(screen.getByRole('heading', { name: 'Review Queue', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('Review Queue works inside a preparation. Choose where you work.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Agentic AI' })).toBeInTheDocument();
    expect(mounts).toBe(0);
  });

  it("one recording, in a Domain with none open, asks which preparation; the recordings list doesn't", () => {
    const view = renderGate('/recordings/5');
    expect(screen.getByRole('heading', { name: 'Which preparation?' })).toBeInTheDocument();
    expect(mounts).toBe(0);
    view.unmount();
    renderGate('/recordings');
    expect(mounts).toBe(1);
  });

  it('an unowned page with no working context renders', () => {
    state = nowhere();
    const view = renderGate('/question-bank');
    expect(mounts).toBe(1);
    view.unmount();
    renderGate('/interview-practice');
    expect(mounts).toBe(2);
  });

  it('a page that works in the Domain renders with no preparation', () => {
    renderGate('/learn');
    expect(mounts).toBe(1);
  });

  it('a page nothing classifies renders', () => {
    renderGate('/nowhere/at/all');
    expect(mounts).toBe(1);
  });

  it('outside a provider it renders the page', () => {
    state = nowhere({ provided: false, prepState: 'resolving' });
    renderGate('/review');
    expect(mounts).toBe(1);
  });

  // Review finding I2: a page that works without any context (My Preparations, Settings…) stays
  // mounted when a refresh makes the address's preparation unknown -- archiving the open one there
  // must not swap the page out for a false "no longer exists".
  it('a page that needs no context stays mounted when its address\'s preparation becomes unknown', () => {
    state = inDatabricks({ prepState: 'ok', selectedId: 7 });
    renderGate('/preparations?prep=7', 'My Preparations');
    expect(mounts).toBe(1);
    act(() => setPrep({ prepState: 'unknown', selectedId: null }));
    expect(screen.getByRole('heading', { name: 'My Preparations' })).toBeInTheDocument();
    expect(screen.queryByText(/no longer exists/)).not.toBeInTheDocument();
    expect(mounts).toBe(1);
  });

  it('a page that needs no context renders for a preparation elsewhere too', () => {
    state = inDatabricks({ prepState: 'elsewhere', elsewhere: { prep: NAV_PREPARATIONS[3], home: { kind: 'domain', id: 3 } } });
    renderGate('/settings?prep=4', 'Your settings');
    expect(screen.getByRole('heading', { name: 'Your settings' })).toBeInTheDocument();
    expect(mounts).toBe(1);
  });

  // Phase 2, Task 2: a page about one record is never shown under a context the address doesn't support.
  describe('an owned page', () => {
    it('for a preparation elsewhere shows the prompt, and the page never mounts', () => {
      state = inDatabricks({ prepState: 'elsewhere', elsewhere: { prep: CCDAK, domain: KAFKA, inDomain: true } });
      renderGate('/exam-review/9?prep=4');
      expect(screen.getByText('This page is for CCDAK, in Apache Kafka.')).toBeInTheDocument();
      expect(mounts).toBe(0);
    });

    it('whose prep exists nowhere shows the notice, and the page never mounts', () => {
      state = inDatabricks({ prepState: 'unknown' });
      renderGate('/exam-review/9?prep=999');
      expect(screen.getByText(/no longer exists/)).toBeInTheDocument();
      expect(mounts).toBe(0);
    });

    it('renders with no preparation open, and with its own', () => {
      const first = renderGate('/subjects/7');
      expect(mounts).toBe(1);
      first.unmount();
      state = inDatabricks({ prepState: 'ok', selectedId: 7, selected: ASSOCIATE });
      renderGate('/exam-review/9?prep=7');
      expect(mounts).toBe(2);
    });

    it('is never unmounted by a refresh that keeps the resolution', () => {
      state = inDatabricks({ prepState: 'ok', selectedId: 7, selected: ASSOCIATE });
      renderGate('/exam-review/9?prep=7');
      act(() => setPrep({ loading: true }));
      act(() => setPrep({ loading: false, preparations: [...NAV_PREPARATIONS] }));
      expect(mounts).toBe(1);
    });
  });

  it('a refresh never unmounts the page', () => {
    state = inDatabricks({ prepState: 'ok', selectedId: 7, selected: ASSOCIATE });
    renderGate('/question-bank?prep=7');
    expect(mounts).toBe(1);
    setPrep({ loading: true });
    setPrep({ loading: false, preparations: [...NAV_PREPARATIONS] });
    expect(mounts).toBe(1);
    expect(screen.getByRole('heading', { name: 'The page' })).toBeInTheDocument();
  });

  it('after "Open it in Databricks", focus moves to the page\'s heading', async () => {
    const confirmElsewhere = vi.fn(() => setPrep({
      prepState: 'ok', elsewhere: null, selectedId: 7, selected: ASSOCIATE,
    }));
    state = nowhere({
      context: { kind: 'domain', id: 3 }, domain: KAFKA,
      prepState: 'elsewhere', elsewhere: { prep: ASSOCIATE, domain: DATABRICKS, inDomain: true }, confirmElsewhere,
    });
    renderGate('/question-bank?prep=7', 'Question Bank');
    await userEvent.click(screen.getByRole('button', { name: 'Open it in Databricks' }));
    const heading = await screen.findByRole('heading', { name: 'Question Bank', level: 1 });
    await waitFor(() => expect(document.activeElement).toBe(heading));
  });

  it('a focus route that needs a preparation asks before the round starts', () => {
    renderGate('/interview-practice/12/record');
    expect(screen.getByRole('heading', { name: 'Which preparation?' })).toBeInTheDocument();
    expect(mounts).toBe(0);
  });
});

// Domain navigation Phase 3 (D21): a paper that names no preparation opens as no one's.
describe('PrepGate and an exam paper', () => {
  it('an exam paper in a Domain with no preparation open is shown, with no "Which preparation?"', () => {
    renderGate('/exam/7', 'The paper');
    expect(screen.getByRole('heading', { name: 'The paper' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Which preparation?' })).toBeNull();
    expect(mounts).toBe(1);
  });
});
