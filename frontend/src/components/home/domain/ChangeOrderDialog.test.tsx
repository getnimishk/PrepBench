// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ChangeOrderButton } from './ChangeOrderDialog';
import type { DomainTrack } from '../../../types/subject';

const setLearningDomainOrder = vi.fn();
vi.mock('../../../services/api', () => ({ setLearningDomainOrder: (...a: unknown[]) => setLearningDomainOrder(...a) }));

const track = (id: number, name: string, is_archived = false): DomainTrack => ({ id, name, kind: 'certification', is_archived, position: id });
const setup = (tracks: DomainTrack[]) => {
  const refresh = vi.fn().mockResolvedValue(undefined);
  render(<ChangeOrderButton domainId={50} tracks={tracks} refresh={refresh} />);
  fireEvent.click(screen.getByRole('button', { name: 'Change order' }));
  return refresh;
};
const rows = () => within(screen.getByRole('list', { name: 'Order of preparations' })).getAllByRole('listitem').map((li) => li.textContent);

beforeEach(() => setLearningDomainOrder.mockReset());

describe('ChangeOrderDialog', () => {
  it('moves a member and saves the full list once, then refreshes', async () => {
    setLearningDomainOrder.mockResolvedValue({});
    const refresh = setup([track(1, 'Associate'), track(2, 'Professional'), track(3, 'Platform')]);
    fireEvent.click(screen.getByRole('button', { name: 'Move Platform up' }));
    expect(rows()[1]).toContain('Platform');
    fireEvent.click(screen.getByRole('button', { name: 'Save order' }));
    await waitFor(() => expect(setLearningDomainOrder).toHaveBeenCalledWith(50, [1, 3, 2]));
    expect(setLearningDomainOrder).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('a 422 keeps the dialog open with the message', async () => {
    setLearningDomainOrder.mockRejectedValueOnce({ response: { status: 422, data: { detail: 'The order must list every preparation in the Domain once.' } } });
    setup([track(1, 'Associate'), track(2, 'Professional')]);
    fireEvent.click(screen.getByRole('button', { name: 'Save order' }));
    expect(await screen.findByText('The order must list every preparation in the Domain once.')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('focus returns to Change order', async () => {
    setup([track(1, 'Associate'), track(2, 'Professional')]);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Change order' })));
    expect(setLearningDomainOrder).not.toHaveBeenCalled();
  });

  it('Change order lists an archived member, labelled', () => {
    setup([track(1, 'Associate'), track(2, 'Old', true)]);
    expect(rows()[1]).toContain('Old');
    expect(rows()[1]).toContain('archived');
  });

  it('with one active and one archived member, both can be moved and the PUT sends both in the new order', async () => {
    setLearningDomainOrder.mockResolvedValue({});
    setup([track(1, 'Associate'), track(2, 'Old', true)]);
    fireEvent.click(screen.getByRole('button', { name: 'Move Old up' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save order' }));
    await waitFor(() => expect(setLearningDomainOrder).toHaveBeenCalledWith(50, [2, 1]));
    expect(setLearningDomainOrder).toHaveBeenCalledTimes(1);
  });
});
