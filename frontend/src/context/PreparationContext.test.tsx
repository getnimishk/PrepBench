// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { PreparationProvider, usePreparation } from './PreparationContext';
import { usePrepLink } from './usePrepLink';
import { PreparationPicker } from '../components/common/PreparationPicker';
import { connection } from '../services/connection';
import { RESOLVING_CAPABILITIES } from '../services/capabilities';

const mockGetSubjects = vi.fn();
const mockGetDomains = vi.fn();
vi.mock('../services/api', () => ({
  getSubjects: (...a: any[]) => mockGetSubjects(...a),
  getLearningDomains: (...a: any[]) => mockGetDomains(...a),
}));

const PSM = {
  id: 1, name: 'Scrum / PSM I', kind: 'certification', is_archived: false, question_count: 709, pass_mark: 85,
  readiness: { recent_scores: [], mock_count: 0 },
};

/** The provider reads the address, so it is always rendered under a router. */
const renderAt = (ui: React.ReactElement, path = '/') =>
  render(<MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>);

const Count: React.FC = () => {
  const { preparations, loading, error } = usePreparation();
  if (loading) return <p>loading</p>;
  return <p>{error ? `error: ${error}` : `${preparations.length} preparation(s)`}</p>;
};

beforeEach(() => {
  mockGetSubjects.mockReset();
  mockGetDomains.mockReset();
  mockGetDomains.mockResolvedValue([]);
  connection.report('online');
  localStorage.clear();
});

afterEach(() => {
  connection.report('online');
});

describe('PreparationProvider', () => {
  it('asks for the list again as soon as the server answers', async () => {
    mockGetSubjects.mockRejectedValueOnce({ isAxiosError: true, request: {} }).mockResolvedValue([PSM]);
    // What the request interceptors report when a request gets no answer.
    connection.report('unreachable');
    renderAt(<PreparationProvider><Count /></PreparationProvider>);

    expect(await screen.findByText(/error: Could not load your preparations\./)).toBeInTheDocument();

    act(() => connection.report('online'));
    expect(await screen.findByText('1 preparation(s)')).toBeInTheDocument();
    expect(mockGetSubjects).toHaveBeenCalledTimes(2);
  });

  it('does not keep asking once the list has been read', async () => {
    mockGetSubjects.mockResolvedValue([PSM]);
    renderAt(<PreparationProvider><Count /></PreparationProvider>);
    expect(await screen.findByText('1 preparation(s)')).toBeInTheDocument();

    act(() => connection.report('unreachable'));
    act(() => connection.report('online'));
    expect(mockGetSubjects).toHaveBeenCalledTimes(1);
  });
});

describe('PreparationPicker with the list unread', () => {
  it('says the preparations are unavailable rather than that there are none, and can try again', async () => {
    const user = userEvent.setup();
    mockGetSubjects.mockRejectedValueOnce({ isAxiosError: true, request: {} }).mockResolvedValue([PSM]);
    render(
      <MemoryRouter>
        <PreparationProvider><PreparationPicker /></PreparationProvider>
      </MemoryRouter>,
    );

    const picker = await screen.findByRole('button', { name: /Working in: Preparations unavailable/ });
    await user.click(picker);
    expect(screen.getByText(/Could not load your preparations/)).toBeInTheDocument();
    expect(screen.queryByText(/No preparations yet/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('menuitem', { name: 'Try again' }));
    // The list is readable now, but nothing was ever chosen: the picker says so
    // rather than choosing the first preparation on the learner's behalf.
    expect(await screen.findByRole('button', { name: /Working in: No preparation/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Working in: No preparation/ }));
    expect(screen.getByRole('menuitem', { name: /Scrum \/ PSM I/ })).toBeInTheDocument();
  });
});

describe('Which preparation is selected when none has been chosen', () => {
  const ADF = {
    id: 6, name: 'ADF', kind: 'skill', is_archived: false, question_count: 0,
    readiness: { recent_scores: [], mock_count: 0 },
  };
  const KEY = 'prepbench.selectedContext';

  const Probe: React.FC = () => {
    const { selectedId, selected, loading, capabilities, selectContext, refresh } = usePreparation();
    if (loading) return <p>loading</p>;
    return (
      <div>
        <span data-testid="selected-id">{String(selectedId)}</span>
        <span data-testid="selected-name">{selected?.name ?? 'none'}</span>
        <span data-testid="cert">{String(capabilities.certification)}</span>
        <button onClick={() => selectContext({ kind: 'track', id: 6 })}>Pick ADF</button>
        <button onClick={() => void refresh()}>Refresh</button>
      </div>
    );
  };

  beforeEach(() => {
    localStorage.clear();
  });

  it('is nobody on a first load, not the first preparation in the list', async () => {
    mockGetSubjects.mockResolvedValue([PSM, ADF]);
    renderAt(<PreparationProvider><Probe /></PreparationProvider>);

    expect(await screen.findByTestId('selected-id')).toHaveTextContent('null');
    expect(screen.getByTestId('selected-name')).toHaveTextContent('none');
    expect(screen.getByTestId('cert')).toHaveTextContent('false');
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('is nobody when the stored choice no longer exists, and forgets the stale id', async () => {
    localStorage.setItem(KEY, 't:99');
    mockGetSubjects.mockResolvedValue([PSM, ADF]);
    renderAt(<PreparationProvider><Probe /></PreparationProvider>);

    // While resolving, selected-id is already null, so wait for the load to forget the id.
    await waitFor(() => expect(localStorage.getItem(KEY)).toBeNull());
    expect(screen.getByTestId('selected-id')).toHaveTextContent('null');
  });

  it('keeps a stored choice that still exists', async () => {
    localStorage.setItem(KEY, 't:6');
    mockGetSubjects.mockResolvedValue([PSM, ADF]);
    renderAt(<PreparationProvider><Probe /></PreparationProvider>);

    expect(await screen.findByTestId('selected-id')).toHaveTextContent('6');
    expect(screen.getByTestId('selected-name')).toHaveTextContent('ADF');
  });

  it('keeps a manual choice across a refresh of the list, and stores it', async () => {
    const user = userEvent.setup();
    mockGetSubjects.mockResolvedValue([PSM, ADF]);
    renderAt(<PreparationProvider><Probe /></PreparationProvider>);
    expect(await screen.findByTestId('selected-id')).toHaveTextContent('null');

    await user.click(screen.getByRole('button', { name: 'Pick ADF' }));
    expect(screen.getByTestId('selected-id')).toHaveTextContent('6');
    expect(localStorage.getItem(KEY)).toBe('t:6');

    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(await screen.findByTestId('selected-id')).toHaveTextContent('6');
    expect(mockGetSubjects).toHaveBeenCalledTimes(2);
  });

  it('becomes nobody, not the first preparation, when the chosen one disappears on a refresh', async () => {
    const user = userEvent.setup();
    localStorage.setItem(KEY, 't:6');
    mockGetSubjects.mockResolvedValueOnce([PSM, ADF]).mockResolvedValue([PSM]);
    renderAt(<PreparationProvider><Probe /></PreparationProvider>);
    expect(await screen.findByTestId('selected-id')).toHaveTextContent('6');

    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(await screen.findByTestId('selected-id')).toHaveTextContent('null');
    expect(localStorage.getItem(KEY)).toBeNull();
  });
});

describe('PreparationContext Capabilities & Missing Subject Context', () => {
  const ADF = {
    id: 6,
    name: 'Azure Data Factory',
    kind: 'skill',
    is_archived: false,
    question_count: 0,
    readiness: { recent_scores: [], mock_count: 0 },
  };

  const CapabilityProbe: React.FC = () => {
    const { capabilities, selectedId, selectContext } = usePreparation();
    return (
      <div>
        <span data-testid="selected-id">{String(selectedId)}</span>
        <span data-testid="cert">{String(capabilities.certification)}</span>
        <span data-testid="interview">{String(capabilities.interview)}</span>
        <span data-testid="lab">{String(capabilities.learningLab)}</span>
        <span data-testid="workspace">{String(capabilities.workspace)}</span>
        <button onClick={() => selectContext({ kind: 'track', id: 6 })}>Select ADF</button>
        <button onClick={() => selectContext({ kind: 'track', id: 1 })}>Select PSM</button>
        <button onClick={() => selectContext(null)}>Select Unassigned</button>
      </div>
    );
  };

  it('connects capabilities to PreparationContext and exposes them via usePreparation()', async () => {
    const user = userEvent.setup();
    mockGetSubjects.mockResolvedValue([PSM, ADF]);

    renderAt(
      <PreparationProvider>
        <CapabilityProbe />
      </PreparationProvider>,
    );

    // Nothing chosen yet: unassigned, never the first preparation in the list.
    expect(await screen.findByTestId('selected-id')).toHaveTextContent('null');
    expect(screen.getByTestId('cert')).toHaveTextContent('false');

    // Pick PSM I (id: 1)
    await user.click(screen.getByRole('button', { name: 'Select PSM' }));
    expect(screen.getByTestId('selected-id')).toHaveTextContent('1');
    expect(screen.getByTestId('cert')).toHaveTextContent('true');
    expect(screen.getByTestId('interview')).toHaveTextContent('false');
    expect(screen.getByTestId('lab')).toHaveTextContent('false');
    expect(screen.getByTestId('workspace')).toHaveTextContent('true');

    // Switch to ADF (id: 6)
    await user.click(screen.getByRole('button', { name: 'Select ADF' }));
    expect(screen.getByTestId('selected-id')).toHaveTextContent('6');
    expect(screen.getByTestId('cert')).toHaveTextContent('false'); // ADF is a skill, NOT certification
    expect(screen.getByTestId('interview')).toHaveTextContent('true');
    expect(screen.getByTestId('lab')).toHaveTextContent('true');

    // Switch to Unassigned / null subject context
    await user.click(screen.getByRole('button', { name: 'Select Unassigned' }));
    expect(screen.getByTestId('selected-id')).toHaveTextContent('null');
    // Evaluates strictly to unassigned capabilities, NEVER defaulting to ADF or PSM I
    expect(screen.getByTestId('cert')).toHaveTextContent('false');
    expect(screen.getByTestId('interview')).toHaveTextContent('false');
    expect(screen.getByTestId('lab')).toHaveTextContent('false');
    expect(screen.getByTestId('workspace')).toHaveTextContent('true'); // safe unassigned default
  });
});

describe('A Domain as the context (Domains spec §5)', () => {
  const KEY = 'prepbench.selectedContext';
  const ADF = {
    id: 6, name: 'ADF', kind: 'skill', is_archived: false, question_count: 0, learning_domain_id: 3,
    readiness: { recent_scores: [], mock_count: 0 },
  };
  const AZURE = {
    id: 3, name: 'Azure', display_order: 100, created_at: '2026-12-01T00:00:00', deleted_at: null,
    tracks: [{ id: 6, name: 'ADF', kind: 'skill', is_archived: false }], pack_count: 1, roadmap_count: 0,
    content_packs: [{ pack_id: 'kafka', pack_version: 2, latest_version: 2, title: 'Kafka', chapter_count: 21,
      written_scenario_count: 18, source: 'own', origin: 'learner' }],
    saved_answer_count: 0,
  };
  const GONE = { ...AZURE, id: 4, name: 'Old', deleted_at: '2026-12-02T00:00:00', tracks: [] };

  const Probe: React.FC = () => {
    const { selectedId, active, scope, capabilities, selectContext, loading } = usePreparation();
    if (loading) return <p>loading</p>;
    return (
      <div>
        <span data-testid="selected-id">{String(selectedId)}</span>
        <span data-testid="active">{active ? `${active.kind}:${active.name}` : 'none'}</span>
        <span data-testid="scope">{JSON.stringify(scope)}</span>
        <span data-testid="guide">{String(capabilities.studyGuide)}</span>
        <span data-testid="cert">{String(capabilities.certification)}</span>
        <span data-testid="sayit">{String(capabilities.sayItAnswers ?? false)}</span>
        <button onClick={() => selectContext({ kind: 'domain', id: 3 })}>Pick Azure</button>
      </div>
    );
  };

  it('chooses a Domain: no Track is selected, the scope names the Domain, and it is stored', async () => {
    const user = userEvent.setup();
    mockGetSubjects.mockResolvedValue([PSM, ADF]);
    mockGetDomains.mockResolvedValue([AZURE]);
    renderAt(<PreparationProvider><Probe /></PreparationProvider>);
    await user.click(await screen.findByRole('button', { name: 'Pick Azure' }));

    expect(screen.getByTestId('selected-id')).toHaveTextContent('null');
    expect(screen.getByTestId('active')).toHaveTextContent('domain:Azure');
    expect(screen.getByTestId('scope')).toHaveTextContent('{"kind":"domain","id":3}');
    expect(screen.getByTestId('guide')).toHaveTextContent('true');
    expect(screen.getByTestId('cert')).toHaveTextContent('false');
    expect(screen.getByTestId('sayit')).toHaveTextContent('true');
    expect(localStorage.getItem(KEY)).toBe('d:3');
  });

  it('converts the pre-Domains key once: a bare id was a Track', async () => {
    localStorage.setItem('prepbench.selectedPreparationId', '6');
    mockGetSubjects.mockResolvedValue([PSM, ADF]);
    renderAt(<PreparationProvider><Probe /></PreparationProvider>);

    expect(await screen.findByTestId('selected-id')).toHaveTextContent('6');
    expect(screen.getByTestId('scope')).toHaveTextContent('6');
    expect(localStorage.getItem(KEY)).toBe('t:6');
    expect(localStorage.getItem('prepbench.selectedPreparationId')).toBeNull();
  });

  it('is nobody when the stored Domain was deleted, never one of its Tracks', async () => {
    localStorage.setItem(KEY, 'd:4');
    mockGetSubjects.mockResolvedValue([PSM, ADF]);
    mockGetDomains.mockResolvedValue([AZURE, GONE]);
    renderAt(<PreparationProvider><Probe /></PreparationProvider>);

    expect(await screen.findByTestId('active')).toHaveTextContent('none');
    expect(screen.getByTestId('selected-id')).toHaveTextContent('null');
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('keeps a stored Domain while the Domains cannot be read, and the preparations still load', async () => {
    localStorage.setItem(KEY, 'd:3');
    mockGetSubjects.mockResolvedValue([PSM, ADF]);
    mockGetDomains.mockRejectedValue({ isAxiosError: true, request: {} });
    renderAt(<PreparationProvider><Probe /></PreparationProvider>);

    expect(await screen.findByTestId('selected-id')).toHaveTextContent('null');
    expect(screen.getByTestId('active')).toHaveTextContent('none');
    expect(localStorage.getItem(KEY)).toBe('d:3');
  });
});

describe('The header and the address, resolved together (navigation design §5.1-5.2)', () => {
  const KEY = 'prepbench.selectedContext';
  const track = (id: number, name: string, kind: string, domainId: number | null) => ({
    id, name, slug: `prep-${id}`, kind, is_archived: false, question_count: kind === 'certification' ? 5 : 0,
    learning_domain_id: domainId, content_packs: [], readiness: { recent_scores: [], mock_count: 0 },
  });
  const A = track(7, 'Associate', 'certification', 2);
  const P = track(8, 'Professional', 'certification', 2);
  const K = track(4, 'CCDAK', 'certification', 3);
  const S = track(5, 'Agentic AI', 'skill', null);
  const domain = (id: number, name: string, ids: number[]) => ({
    id, name, display_order: 100, created_at: '2026-12-01T00:00:00', deleted_at: null,
    tracks: ids.map((i) => ({ id: i, name: `Prep ${i}`, kind: 'certification', is_archived: false })),
    pack_count: 0, roadmap_count: 0, content_packs: [], saved_answer_count: 0,
  });
  const D2 = domain(2, 'Databricks', [7, 8]);
  const D3 = domain(3, 'Apache Kafka', [4]);

  const NavProbe: React.FC = () => {
    const {
      selectedId, prepState, context, active, domain: header, openPreparation, confirmElsewhere, loading,
      selectContext, selectCreatedPreparation, refresh, capabilities,
    } = usePreparation();
    const location = useLocation();
    const navigate = useNavigate();
    const navType = useNavigationType();
    const prepLink = usePrepLink();
    return (
      <div>
        <span data-testid="loading">{String(loading)}</span>
        <span data-testid="selected-id">{String(selectedId)}</span>
        <span data-testid="state">{prepState}</span>
        <span data-testid="context">{context ? `${context.kind}:${context.id}` : 'none'}</span>
        <span data-testid="active">{active?.name ?? 'none'}</span>
        <span data-testid="domain">{header?.name ?? 'none'}</span>
        <span data-testid="address">{location.pathname + location.search}</span>
        <span data-testid="link">{prepLink('/question-bank')}</span>
        <span data-testid="nav-type">{navType}</span>
        <span data-testid="caps">{JSON.stringify(capabilities)}</span>
        <button onClick={() => openPreparation(7, '/question-bank')}>Open A bank</button>
        <button onClick={() => openPreparation(7)}>Open A</button>
        <button onClick={() => openPreparation(5, '/question-bank')}>Open S bank</button>
        <button onClick={() => confirmElsewhere()}>Confirm</button>
        <button onClick={() => selectContext({ kind: 'domain', id: 3 })}>Pick Kafka</button>
        <button onClick={() => selectContext({ kind: 'track', id: 5 })}>Pick S</button>
        <button onClick={() => selectContext(null)}>Pick all contexts</button>
        <button onClick={() => selectCreatedPreparation(9)}>Created 9</button>
        <button onClick={() => { void refresh(); }}>Refresh</button>
        <button onClick={() => navigate(-1)}>Back</button>
      </div>
    );
  };

  const start = async (path: string, stored: string | null, entries?: string[]) => {
    if (stored) localStorage.setItem(KEY, stored);
    mockGetSubjects.mockResolvedValue([A, P, K, S]);
    mockGetDomains.mockResolvedValue([D2, D3]);
    render(
      <MemoryRouter initialEntries={entries ?? [path]} initialIndex={entries ? entries.length - 1 : 0}>
        <PreparationProvider><NavProbe /></PreparationProvider>
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('false'));
  };
  const text = (id: string) => screen.getByTestId(id).textContent;

  // Final review, Important 1: a list that could not be read is not a list without the choice.
  it('a failed first load keeps the stored choice and calls nothing unknown', async () => {
    localStorage.setItem(KEY, 't:5');
    mockGetSubjects.mockRejectedValue({ isAxiosError: true, request: {} });
    mockGetDomains.mockResolvedValue([D2, D3]);
    render(
      <MemoryRouter initialEntries={['/?prep=7']}>
        <PreparationProvider><NavProbe /></PreparationProvider>
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('false'));
    expect(text('state')).not.toBe('unknown');
    expect(localStorage.getItem(KEY)).toBe('t:5');
  });

  // Phase 1 (the learner's ruling 2): a header pick opens the picked context's Home.
  it('a header pick of a Domain opens its Home, dropping the page and its parameters', async () => {
    const user = userEvent.setup();
    await start('/question-bank?prep=7&question=12', 'd:2');
    await user.click(screen.getByRole('button', { name: 'Pick Kafka' }));
    expect(text('address')).toBe('/');
    expect(text('nav-type')).toBe('PUSH');
    expect(localStorage.getItem(KEY)).toBe('d:3');
  });

  // Revision 3: Back restores the address, never the header; the prompt stands until confirmed.
  it('Back after a header pick restores the address, not the header', async () => {
    const user = userEvent.setup();
    await start('/question-bank?prep=7&question=12', 'd:2');
    await user.click(screen.getByRole('button', { name: 'Pick Kafka' }));
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(text('address')).toBe('/question-bank?prep=7&question=12');
    expect(localStorage.getItem(KEY)).toBe('d:3');
    expect(text('state')).toBe('elsewhere');
    expect(text('selected-id')).toBe('null');

    await user.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(localStorage.getItem(KEY)).toBe('d:2');
    expect(text('selected-id')).toBe('7');
    expect(text('address')).toBe('/question-bank?prep=7&question=12');
  });

  // Review finding I1: "All contexts at a glance" is a choice too, so Back to an address naming a
  // preparation asks instead of quietly making that preparation's Domain the header.
  it('Back after clearing the header asks, and leaves the header cleared', async () => {
    const user = userEvent.setup();
    await start('/question-bank?prep=7', 'd:2');
    await user.click(screen.getByRole('button', { name: 'Pick all contexts' }));
    expect(text('address')).toBe('/');
    expect(localStorage.getItem(KEY)).toBe('none');
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(text('address')).toBe('/question-bank?prep=7');
    expect(text('state')).toBe('elsewhere');
    expect(text('context')).toBe('none');
    expect(localStorage.getItem(KEY)).toBe('none');

    await user.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(localStorage.getItem(KEY)).toBe('d:2');
    expect(text('selected-id')).toBe('7');
  });

  it('a cleared header is remembered across a reload, and a copied link still asks', async () => {
    await start('/question-bank?prep=7', 'none');
    expect(text('state')).toBe('elsewhere');
    expect(text('context')).toBe('none');
  });

  it('a header pick of a standalone preparation opens its Home', async () => {
    const user = userEvent.setup();
    await start('/learn', 'd:2');
    await user.click(screen.getByRole('button', { name: 'Pick S' }));
    expect(text('address')).toBe('/');
    expect(localStorage.getItem(KEY)).toBe('t:5');
    expect(text('selected-id')).toBe('5');
  });

  it('confirming a standalone preparation\'s prompt keeps the page without its prep', async () => {
    const user = userEvent.setup();
    await start('/question-bank?prep=5', 'd:2');
    expect(text('state')).toBe('elsewhere');
    await user.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(localStorage.getItem(KEY)).toBe('t:5');
    expect(text('address')).toBe('/question-bank');
    expect(text('selected-id')).toBe('5');
  });

  it('selectCreatedPreparation makes the new preparation the header without navigating', async () => {
    const user = userEvent.setup();
    await start('/preparations/new', 'd:2');
    // As the creating page does: the list is refreshed with the new one, then it is chosen.
    mockGetSubjects.mockResolvedValue([A, P, K, S, track(9, 'New one', 'skill', null)]);
    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    await user.click(screen.getByRole('button', { name: 'Created 9' }));
    await waitFor(() => expect(localStorage.getItem(KEY)).toBe('t:9'));
    expect(text('selected-id')).toBe('9');
    expect(text('address')).toBe('/preparations/new');
  });

  it('while resolving, capabilities are the neutral profile and no preparation is selected', async () => {
    mockGetSubjects.mockReturnValue(new Promise(() => {}));
    mockGetDomains.mockResolvedValue([D2, D3]);
    localStorage.setItem(KEY, 't:1');
    render(
      <MemoryRouter initialEntries={['/question-bank?prep=1']}>
        <PreparationProvider><NavProbe /></PreparationProvider>
      </MemoryRouter>,
    );
    expect(text('state')).toBe('resolving');
    expect(text('selected-id')).toBe('null');
    expect(text('active')).toBe('none');
    expect(text('caps')).toBe(JSON.stringify(RESOLVING_CAPABILITIES));
  });

  // Review focus 5: a refresh never returns to resolving, so the gate never unmounts a page.
  it('a refresh after the first load keeps the resolution', async () => {
    const user = userEvent.setup();
    await start('/question-bank?prep=7', 'd:2');
    expect(text('state')).toBe('ok');
    let release: (list: unknown[]) => void = () => {};
    mockGetSubjects.mockReturnValue(new Promise((resolve) => { release = resolve; }));
    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(text('state')).toBe('ok');
    expect(text('selected-id')).toBe('7');
    await act(async () => { release([P, K, S]); });
    await waitFor(() => expect(text('state')).toBe('unknown'));
  });

  it('renders the address\'s preparation inside the header Domain', async () => {
    await start('/?prep=7', 'd:2');
    expect(text('selected-id')).toBe('7');
    expect(text('state')).toBe('ok');
    expect(text('context')).toBe('domain:2');
    expect(text('domain')).toBe('Databricks');
    expect(text('active')).toBe('Associate');
  });

  it('follows a stored preparation into its new Domain and stores it', async () => {
    await start('/', 't:7');
    await waitFor(() => expect(text('context')).toBe('domain:2'));
    expect(text('selected-id')).toBe('null');
    expect(localStorage.getItem(KEY)).toBe('d:2');
  });

  it('adopts an explicit address on a fresh profile', async () => {
    await start('/question-bank?prep=8', null);
    await waitFor(() => expect(localStorage.getItem(KEY)).toBe('d:2'));
    expect(text('context')).toBe('domain:2');
    expect(text('selected-id')).toBe('8');
  });

  it('shows elsewhere and changes nothing until confirmed', async () => {
    const user = userEvent.setup();
    await start('/question-bank?prep=7', 't:5');
    expect(text('state')).toBe('elsewhere');
    expect(text('selected-id')).toBe('null');
    expect(localStorage.getItem(KEY)).toBe('t:5');

    await user.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(text('context')).toBe('domain:2');
    expect(text('selected-id')).toBe('7');
    expect(text('address')).toBe('/question-bank?prep=7');
    expect(localStorage.getItem(KEY)).toBe('d:2');
  });

  it('openPreparation navigates and never touches the header', async () => {
    const user = userEvent.setup();
    await start('/', 'd:2');
    await user.click(screen.getByRole('button', { name: 'Open A bank' }));
    expect(text('address')).toBe('/question-bank?prep=7');
    expect(localStorage.getItem(KEY)).toBe('d:2');
  });

  // Standalone addresses never carry prep: opening the standalone header's own page is the page.
  it('openPreparation of the standalone header opens its page without prep', async () => {
    const user = userEvent.setup();
    await start('/learn', 't:5');
    await user.click(screen.getByRole('button', { name: 'Open S bank' }));
    expect(text('address')).toBe('/question-bank');
    expect(text('selected-id')).toBe('5');
  });

  it('openPreparation for a preparation elsewhere leads to the prompt, not a header change', async () => {
    const user = userEvent.setup();
    await start('/', 't:5');
    await user.click(screen.getByRole('button', { name: 'Open A' }));
    expect(text('address')).toBe('/?prep=7');
    expect(text('state')).toBe('elsewhere');
    expect(localStorage.getItem(KEY)).toBe('t:5');
  });

  it('reads ?subject= on the question bank and rewrites it to prep without a history entry', async () => {
    const user = userEvent.setup();
    await start('', 'd:2', ['/', '/question-bank?subject=7']);
    await waitFor(() => expect(text('address')).toBe('/question-bank?prep=7'));
    expect(text('selected-id')).toBe('7');
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(text('address')).toBe('/');
  });

  it('?subject= is rewritten to prep on any page, without a history entry', async () => {
    const user = userEvent.setup();
    await start('', 'd:2', ['/', '/exam-setup?subject=7&kind=mock']);
    await waitFor(() => expect(text('address')).toBe('/exam-setup?kind=mock&prep=7'));
    expect(text('nav-type')).toBe('REPLACE');
    expect(text('selected-id')).toBe('7');
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(text('address')).toBe('/');
  });

  it('a slug is read on the Certification hub', async () => {
    await start('/certification?subject=prep-7', 'd:2');
    await waitFor(() => expect(text('address')).toBe('/certification?prep=7'));
    expect(text('selected-id')).toBe('7');
  });

  it('a slug is read on the Interview hub', async () => {
    await start('/interview?subject=prep-4', 'd:3');
    await waitFor(() => expect(text('address')).toBe('/interview?prep=4'));
    expect(text('selected-id')).toBe('4');
  });

  it('on the hubs a slug wins over an id, so a preparation named "4" is reached, not the one holding id 4', async () => {
    const FOUR = { ...track(40, '4', 'certification', null), slug: '4' };
    mockGetSubjects.mockResolvedValue([A, P, K, S, FOUR]);
    mockGetDomains.mockResolvedValue([D2, D3]);
    render(
      <MemoryRouter initialEntries={['/certification?subject=4']}>
        <PreparationProvider><NavProbe /></PreparationProvider>
      </MemoryRouter>,
    );
    await waitFor(() => expect(text('address')).toBe('/certification'));
    expect(text('selected-id')).toBe('40');
  });

  it('a slug no preparation has leaves the address and is unknown', async () => {
    await start('/certification?subject=no-such-prep', 'd:2');
    expect(text('state')).toBe('unknown');
    expect(text('address')).toBe('/certification?subject=no-such-prep');
    expect(text('selected-id')).toBe('null');
  });

  it('the standalone header\'s own subject is dropped, not turned into prep', async () => {
    await start('/question-bank?subject=5', 't:5');
    await waitFor(() => expect(text('address')).toBe('/question-bank'));
    expect(text('selected-id')).toBe('5');
    expect(text('state')).toBe('ok');
  });

  it('names no preparation and nothing as unknown while the list is still loading', async () => {
    let release: (list: unknown[]) => void = () => {};
    mockGetSubjects.mockReturnValue(new Promise((resolve) => { release = resolve; }));
    mockGetDomains.mockResolvedValue([D2, D3]);
    localStorage.setItem(KEY, 'd:2');
    render(
      <MemoryRouter initialEntries={['/?prep=7']}>
        <PreparationProvider><NavProbe /></PreparationProvider>
      </MemoryRouter>,
    );
    expect(text('state')).toBe('resolving');
    expect(text('selected-id')).toBe('null');
    expect(localStorage.getItem(KEY)).toBe('d:2');

    await act(async () => { release([]); });
    await waitFor(() => expect(text('state')).toBe('unknown'));
  });

  it('usePrepLink carries the preparation inside a Domain', async () => {
    await start('/?prep=7', 'd:2');
    expect(text('link')).toBe('/question-bank?prep=7');
  });

  it('usePrepLink leaves a standalone preparation\'s addresses as they are', async () => {
    await start('/', 't:5');
    expect(text('link')).toBe('/question-bank');
  });

  it('the header picker names the Domain while one of its preparations is open', async () => {
    localStorage.setItem(KEY, 'd:2');
    mockGetSubjects.mockResolvedValue([A, P, K, S]);
    mockGetDomains.mockResolvedValue([D2, D3]);
    render(
      <MemoryRouter initialEntries={['/?prep=7']}>
        <PreparationProvider><PreparationPicker /></PreparationProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByRole('button', { name: 'Working in: Databricks. Change where you work' }))
      .toBeInTheDocument();
  });
});
