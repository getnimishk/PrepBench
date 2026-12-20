// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PackVersionDialog, type PackChange } from './PackVersionDialog';

const upgrade = (extra: Partial<PackChange> = {}): PackChange => ({
  kind: 'upgrade', packId: 'adf', title: 'Azure Data Factory', fromVersion: 2, toVersion: 3, contextName: 'Azure', ...extra,
});

const show = (change: PackChange | null) => render(
  <MemoryRouter>
    <PackVersionDialog change={change} preparationId={null} onCancel={vi.fn()} onConfirm={vi.fn()} />
  </MemoryRouter>,
);

describe('PackVersionDialog: a Domain upgrade lists who moves (Domains spec §6.2)', () => {
  it('lists every following preparation, and every one with its own pin as not affected', () => {
    show(upgrade({
      followers: {
        learning_domain_id: 3, pack_id: 'adf', domain_version: 2,
        following: [
          { subject_id: 6, name: 'ADF', kind: 'skill', own_version: null },
          { subject_id: 9, name: 'DP-203', kind: 'certification', own_version: null },
        ],
        overriding: [{ subject_id: 8, name: 'Fabric', kind: 'skill', own_version: 1 }],
      },
    }));
    const dialog = screen.getByRole('dialog', { name: 'Update Azure Data Factory to version 3?' });
    expect(within(dialog).getByText('Moves to version 3 too: ADF and DP-203.')).toBeInTheDocument();
    expect(within(dialog).getByText('Not affected, because they keep their own pin: Fabric (version 1).')).toBeInTheDocument();
    expect(within(dialog).getByText(/your version 2 attempts stay readable as version 2 history/)).toBeInTheDocument();
  });

  it('says so when nothing follows the Domain', () => {
    show(upgrade({ followers: { learning_domain_id: 3, pack_id: 'adf', domain_version: 2, following: [], overriding: [] } }));
    expect(screen.getByText('No preparation in this Domain follows its pin.')).toBeInTheDocument();
  });

  it('lists no one for a preparation\'s own pin', () => {
    show(upgrade());
    expect(screen.queryByText(/Moves to version/)).not.toBeInTheDocument();
    expect(screen.getByText('Azure reads version 2 now.')).toBeInTheDocument();
  });

  it('shows nothing when there is no change to confirm', () => {
    show(null);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
