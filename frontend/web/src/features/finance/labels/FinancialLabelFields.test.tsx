import { it, expect, vi } from 'vitest';
import { exitFinancialLabelEdit } from './FinancialLabelsPage';

it.each([true, false])('отмена правки при busy=%s', (busy) => {
  const discard = vi.fn(),
    reset = vi.fn(),
    after = vi.fn();
  const confirmDiscard = vi.fn((_dirty: boolean, _reset: () => void) => {});
  exitFinancialLabelEdit(
    { busy, dirty: true, discard, confirmDiscard },
    {
      id: '1',
      name: 'А',
      direction: 'both',
      currency: 'RUB',
      unit: 'day',
      vat_mode: 'rate',
      vat_rate_basis_points: 1750,
      archived: true,
      note: null,
      revision: 1,
    },
    reset,
    after,
  );
  for (const fn of [discard, reset, after]) expect(fn).not.toHaveBeenCalled();
  if (busy) return expect(confirmDiscard).not.toHaveBeenCalled();
  expect(confirmDiscard).toHaveBeenCalledWith(true, expect.any(Function));
  confirmDiscard.mock.calls[0][1]();
  expect(reset).toHaveBeenCalledWith(
    expect.objectContaining({ name: 'А', archived: true, vatRate: '17,5' }),
  );
  expect(discard).toHaveBeenCalledOnce();
  expect(after).toHaveBeenCalledOnce();
});
