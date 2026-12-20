import { it, expect, vi } from 'vitest';
import { exitPaymentEdit } from './PaymentsPage';
it.each([true, false])('отмена правки распределения, busy=%s', (busy) => {
  const discard = vi.fn(),
    restore = vi.fn(),
    after = vi.fn(),
    confirmDiscard = vi.fn((_dirty: boolean, _close: () => void) => {});
  exitPaymentEdit(
    { busy, dirty: true, discard, confirmDiscard },
    [
      { invoice_id: '5', amount_minor: 45000 },
      { invoice_id: '6', amount_minor: 123 },
    ],
    restore,
    after,
  );
  for (const f of [discard, restore, after]) expect(f).not.toHaveBeenCalled();
  if (busy) return expect(confirmDiscard).not.toHaveBeenCalled();
  expect(confirmDiscard).toHaveBeenCalledWith(true, expect.any(Function));
  confirmDiscard.mock.calls[0][1]();
  expect(restore).toHaveBeenCalledWith({ '5': '450,00', '6': '1,23' });
  expect(discard).toHaveBeenCalledOnce();
  expect(after).toHaveBeenCalledOnce();
});
