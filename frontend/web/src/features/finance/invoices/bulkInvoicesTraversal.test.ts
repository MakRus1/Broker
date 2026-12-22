import { expect, it } from 'vitest';
import { translate } from '../../../../../shared/i18n/catalog';
import { bulkInvoiceProblem, type SelectableCharge } from './bulkInvoices';

const charge = {
  id: 'a',
  direction: 'income',
  counterparty_id: 'party',
  contract_id: null,
  invoice_currency: 'RUB',
  archived: false,
} as SelectableCharge;

it('читает каждую позицию совместимого списка за один проход', () => {
  const reads = Array<number>(500).fill(0);
  const items = reads.map((_, index) => ({ ...charge, id: String(index) }));
  for (const [index, item] of items.entries()) {
    Object.defineProperty(items, index, {
      get() {
        reads[index] += 1;
        return item;
      },
    });
  }

  expect(bulkInvoiceProblem(items)).toBeUndefined();
  expect([1, 2]).toContain(reads[0]);
  expect(reads.slice(1)).toEqual(Array<number>(499).fill(1));
});

it.each(['ru', 'en'] as const)('сохраняет приоритет ошибок для локали %s', (locale) => {
  const mismatch = { ...charge, counterparty_id: 'other' };
  const archived = { ...charge, archived: true };
  const invoiced = { ...charge, invoice: {} } as SelectableCharge;

  expect(bulkInvoiceProblem([], locale)).toBe(translate(locale, 'bulk.selectCharges'));
  expect(bulkInvoiceProblem([charge, mismatch], locale)).toBe(
    translate(locale, 'bulk.sameChargeParties'),
  );
  for (const unavailable of [archived, invoiced]) {
    expect(bulkInvoiceProblem([charge, mismatch, unavailable], locale)).toBe(
      translate(locale, 'bulk.uninvoicedCharges'),
    );
  }
  expect(bulkInvoiceProblem([archived, ...Array<SelectableCharge>(500).fill(charge)], locale)).toBe(
    translate(locale, 'bulk.chargeLimit'),
  );
});
