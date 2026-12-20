import { expect, it, vi } from 'vitest';
import { saveRecord } from '../../../shared/ui/record/RecordForm';
import { exitRecordEdit } from '../../../shared/ui/record/recordExit';
import { parseAllocations, selectedInvoices } from './PaymentsPage';

const saved = [
  { invoice_id: '5', amount_minor: 45000 },
  { invoice_id: '6', amount_minor: 123 },
];

it.each([true, false])('отмена правки распределения, busy=%s', (busy) => {
  const discard = vi.fn();
  const after = vi.fn();
  const confirmDiscard = vi.fn((_dirty: boolean, _close: () => void) => {});
  let rows: Record<string, string> = { '5': '1', '7': '2' };
  const reset = () => {
    rows = selectedInvoices(saved);
  };
  exitRecordEdit({ busy, dirty: true, discard, confirmDiscard, reset }, after);
  expect(rows).toEqual({ '5': '1', '7': '2' });
  expect(discard).not.toHaveBeenCalled();
  expect(after).not.toHaveBeenCalled();
  if (busy) return expect(confirmDiscard).not.toHaveBeenCalled();
  expect(confirmDiscard).toHaveBeenCalledWith(true, expect.any(Function));
  confirmDiscard.mock.calls[0][1]();
  expect(rows).toEqual({ '5': '450,00', '6': '1,23' });
  expect(discard).toHaveBeenCalledOnce();
  expect(after).toHaveBeenCalledOnce();
});

it('ошибки суммы не удаляют строки, допускается частичное распределение', () => {
  const rows = selectedInvoices(saved);
  expect(parseAllocations(rows, 45122)).toBe('forms.theAllocatedAmountExceedsThePaymentAmount');
  for (const text of ['', '0', '-1', '1.234']) {
    rows['6'] = text;
    expect(parseAllocations(rows, 45123)).toBe('forms.enterAPositiveAmountForEachSelectedInvoice');
  }
  rows['6'] = '1.23';
  expect(parseAllocations(rows, 45123)).toEqual(saved);
  expect(parseAllocations(rows, 50000)).toEqual(saved);
  expect(parseAllocations({}, 50000)).toEqual([]);
});

it('двойная отправка и повтор после сбоя сохраняют обе строки без дубликатов', async () => {
  const rows = selectedInvoices(saved);
  const lock = { current: false };
  const done = vi.fn();
  const failed = vi.fn();
  const send = vi.fn().mockRejectedValueOnce('сбой').mockResolvedValueOnce(true);
  const submit = () => saveRecord(lock, () => send(parseAllocations(rows, 45123)), done, failed);
  await Promise.all([submit(), submit()]);
  expect(send).toHaveBeenCalledTimes(1);
  expect(failed).toHaveBeenCalledWith('сбой');
  expect(done).not.toHaveBeenCalled();
  await submit();
  expect(send.mock.calls).toEqual([[saved], [saved]]);
  expect(done).toHaveBeenCalledOnce();
});
