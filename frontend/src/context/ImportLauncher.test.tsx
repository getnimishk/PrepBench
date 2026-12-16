// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, { useContext } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { ImportLauncherProvider } from './ImportLauncher';
import { ImportLauncherContext, type StagedImportState } from './importLauncherContext';

let mockPrep: Record<string, unknown>;
vi.mock('./PreparationContext', () => ({ usePreparation: () => mockPrep }));
// The modal itself is not under test: it hands the staged rows to the audit studio.
vi.mock('../components/question_bank/ImportModal', () => ({
  ImportModal: ({ open, onOpenAuditStudio }: { open: boolean; onOpenAuditStudio: (q: unknown[]) => void }) =>
    (open ? <button onClick={() => onOpenAuditStudio([{ text: 'Staged row' }])}>Open the audit studio</button> : null),
}));

const Where = () => {
  const l = useLocation();
  const staged = (l.state as StagedImportState | null)?.stagedQuestions?.length ?? 0;
  return <output data-testid="where">{`${l.pathname}${l.search} staged=${staged}`}</output>;
};
const Opener = () => { const { openImport } = useContext(ImportLauncherContext); return <button onClick={openImport}>Import</button>; };

// Phase 2, Task 5: inside a Domain the audit studio opens in the open preparation, so "Which
// preparation?" never stands between the import and its staged rows (a link out of it drops them).
describe('ImportLauncher: the audit studio', () => {
  it('opens in the open preparation, with the staged rows', async () => {
    mockPrep = { provided: true, selectedId: 7, context: { kind: 'domain', id: 2 }, prepState: 'ok' };
    render(
      <MemoryRouter initialEntries={['/?prep=7']}>
        <ImportLauncherProvider>
          <Routes><Route path="/" element={<Opener />} /><Route path="*" element={<Where />} /></Routes>
        </ImportLauncherProvider>
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Import' }));
    await userEvent.click(screen.getByRole('button', { name: 'Open the audit studio' }));
    expect(screen.getByTestId('where').textContent).toBe('/question-bank?prep=7 staged=1');
  });
});
