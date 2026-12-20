// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SittingDialog } from './SittingDialog';

const recordSitting = vi.fn();
vi.mock('../../../services/api', () => ({ recordSitting: (...a: unknown[]) => recordSitting(...a) }));

const setup = (over: Partial<React.ComponentProps<typeof SittingDialog>> = {}) => {
  const props = { open: true, subjectId: 4, name: 'CCDAK', today: '2026-12-17', onClose: vi.fn(), onSaved: vi.fn(), ...over };
  render(<SittingDialog {...props} />);
  return props;
};
const date = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => recordSitting.mockReset());

describe('SittingDialog', () => {
  it('valid until is only offered for a pass', () => {
    setup();
    expect(screen.queryByLabelText('Valid until (optional)')).toBeNull();
    fireEvent.click(screen.getByLabelText('Passed'));
    expect(screen.getByLabelText('Valid until (optional)')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Not passed'));
    expect(screen.queryByLabelText('Valid until (optional)')).toBeNull();
  });

  it('the 422 message shows inline', async () => {
    recordSitting.mockRejectedValueOnce({ response: { status: 422, data: { detail: 'A pass can only be valid after the date it was sat.' } } });
    const p = setup();
    date('Date sat', '2026-12-01');
    fireEvent.click(screen.getByLabelText('Passed'));
    date('Valid until (optional)', '2026-11-01');
    fireEvent.click(screen.getByRole('button', { name: 'Save sitting' }));
    expect(await screen.findByText('A pass can only be valid after the date it was sat.')).toBeInTheDocument();
    expect(p.onSaved).not.toHaveBeenCalled();
  });

  it("the date field's max is the learner's local today", () => {
    setup();
    expect(screen.getByLabelText('Date sat')).toHaveAttribute('max', '2026-12-17');
  });

  it('a date after today is refused in the dialog and nothing is sent', async () => {
    recordSitting.mockResolvedValue({ id: 1 });
    const p = setup();
    date('Date sat', '2026-12-18');
    fireEvent.click(screen.getByLabelText('Not passed'));
    fireEvent.click(screen.getByRole('button', { name: 'Save sitting' }));
    expect(await screen.findByText("The date sat can't be after today.")).toBeInTheDocument();
    expect(recordSitting).not.toHaveBeenCalled();
    date('Date sat', '2026-12-17');
    fireEvent.click(screen.getByRole('button', { name: 'Save sitting' }));
    await waitFor(() => expect(recordSitting).toHaveBeenCalledWith(4, {
      sat_on: '2026-12-17', result: 'failed', valid_until: null, note: null, supersedes_id: null,
    }));
    await waitFor(() => expect(p.onSaved).toHaveBeenCalled());
  });

  it('a correction is prefilled and names the entry it corrects', async () => {
    recordSitting.mockResolvedValue({ id: 9 });
    setup({
      corrects: {
        id: 5, subject_id: 4, sat_on: '2026-03-02', result: 'passed', valid_until: '2028-03-02', supersedes_id: null,
        note: 'first try', created_at: '2026-03-02T10:00:00', effective: true, superseded_by_id: null, corrected_on: null,
      },
    });
    expect(screen.getByLabelText('Date sat')).toHaveValue('2026-03-02');
    expect(screen.getByLabelText('Valid until (optional)')).toHaveValue('2028-03-02');
    fireEvent.click(screen.getByLabelText('Not passed'));
    fireEvent.click(screen.getByRole('button', { name: 'Save sitting' }));
    await waitFor(() => expect(recordSitting).toHaveBeenCalledWith(4, {
      sat_on: '2026-03-02', result: 'failed', valid_until: null, note: 'first try', supersedes_id: 5,
    }));
  });
});
