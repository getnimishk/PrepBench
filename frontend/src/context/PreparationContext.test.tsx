// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { PreparationProvider, usePreparation } from './PreparationContext';
import { PreparationPicker } from '../components/common/PreparationPicker';
import { connection } from '../services/connection';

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
    render(<PreparationProvider><Count /></PreparationProvider>);

    expect(await screen.findByText(/error: Could not load your preparations\./)).toBeInTheDocument();

    act(() => connection.report('online'));
    expect(await screen.findByText('1 preparation(s)')).toBeInTheDocument();
    expect(mockGetSubjects).toHaveBeenCalledTimes(2);
  });

  it('does not keep asking once the list has been read', async () => {
    mockGetSubjects.mockResolvedValue([PSM]);
    render(<PreparationProvider><Count /></PreparationProvider>);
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

    const picker = await screen.findByRole('button', { name: /Preparation: Preparations unavailable/ });
    await user.click(picker);
    expect(screen.getByText(/Could not load your preparations/)).toBeInTheDocument();
    expect(screen.queryByText(/No preparations yet/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('menuitem', { name: 'Try again' }));
    // The list is readable now, but nothing was ever chosen: the picker says so
    // rather than choosing the first preparation on the learner's behalf.
    expect(await screen.findByRole('button', { name: /Preparation: No preparation/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Preparation: No preparation/ }));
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
    const { selectedId, selected, loading, capabilities, select, refresh } = usePreparation();
    if (loading) return <p>loading</p>;
    return (
      <div>
        <span data-testid="selected-id">{String(selectedId)}</span>
        <span data-testid="selected-name">{selected?.name ?? 'none'}</span>
        <span data-testid="cert">{String(capabilities.certification)}</span>
        <button onClick={() => select(6)}>Pick ADF</button>
        <button onClick={() => void refresh()}>Refresh</button>
      </div>
    );
  };

  beforeEach(() => {
    localStorage.clear();
  });

  it('is nobody on a first load, not the first preparation in the list', async () => {
    mockGetSubjects.mockResolvedValue([PSM, ADF]);
    render(<PreparationProvider><Probe /></PreparationProvider>);

    expect(await screen.findByTestId('selected-id')).toHaveTextContent('null');
    expect(screen.getByTestId('selected-name')).toHaveTextContent('none');
    expect(screen.getByTestId('cert')).toHaveTextContent('false');
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('is nobody when the stored choice no longer exists, and forgets the stale id', async () => {
    localStorage.setItem(KEY, 't:99');
    mockGetSubjects.mockResolvedValue([PSM, ADF]);
    render(<PreparationProvider><Probe /></PreparationProvider>);

    expect(await screen.findByTestId('selected-id')).toHaveTextContent('null');
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('keeps a stored choice that still exists', async () => {
    localStorage.setItem(KEY, 't:6');
    mockGetSubjects.mockResolvedValue([PSM, ADF]);
    render(<PreparationProvider><Probe /></PreparationProvider>);

    expect(await screen.findByTestId('selected-id')).toHaveTextContent('6');
    expect(screen.getByTestId('selected-name')).toHaveTextContent('ADF');
  });

  it('keeps a manual choice across a refresh of the list, and stores it', async () => {
    const user = userEvent.setup();
    mockGetSubjects.mockResolvedValue([PSM, ADF]);
    render(<PreparationProvider><Probe /></PreparationProvider>);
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
    render(<PreparationProvider><Probe /></PreparationProvider>);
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
    const { capabilities, selectedId, select } = usePreparation();
    return (
      <div>
        <span data-testid="selected-id">{String(selectedId)}</span>
        <span data-testid="cert">{String(capabilities.certification)}</span>
        <span data-testid="interview">{String(capabilities.interview)}</span>
        <span data-testid="lab">{String(capabilities.learningLab)}</span>
        <span data-testid="workspace">{String(capabilities.workspace)}</span>
        <button onClick={() => select(6)}>Select ADF</button>
        <button onClick={() => select(1)}>Select PSM</button>
        <button onClick={() => select(null)}>Select Unassigned</button>
      </div>
    );
  };

  it('connects capabilities to PreparationContext and exposes them via usePreparation()', async () => {
    const user = userEvent.setup();
    mockGetSubjects.mockResolvedValue([PSM, ADF]);

    render(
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
    render(<PreparationProvider><Probe /></PreparationProvider>);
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
    render(<PreparationProvider><Probe /></PreparationProvider>);

    expect(await screen.findByTestId('selected-id')).toHaveTextContent('6');
    expect(screen.getByTestId('scope')).toHaveTextContent('6');
    expect(localStorage.getItem(KEY)).toBe('t:6');
    expect(localStorage.getItem('prepbench.selectedPreparationId')).toBeNull();
  });

  it('is nobody when the stored Domain was deleted, never one of its Tracks', async () => {
    localStorage.setItem(KEY, 'd:4');
    mockGetSubjects.mockResolvedValue([PSM, ADF]);
    mockGetDomains.mockResolvedValue([AZURE, GONE]);
    render(<PreparationProvider><Probe /></PreparationProvider>);

    expect(await screen.findByTestId('active')).toHaveTextContent('none');
    expect(screen.getByTestId('selected-id')).toHaveTextContent('null');
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('keeps a stored Domain while the Domains cannot be read, and the preparations still load', async () => {
    localStorage.setItem(KEY, 'd:3');
    mockGetSubjects.mockResolvedValue([PSM, ADF]);
    mockGetDomains.mockRejectedValue({ isAxiosError: true, request: {} });
    render(<PreparationProvider><Probe /></PreparationProvider>);

    expect(await screen.findByTestId('selected-id')).toHaveTextContent('null');
    expect(screen.getByTestId('active')).toHaveTextContent('none');
    expect(localStorage.getItem(KEY)).toBe('d:3');
  });
});
