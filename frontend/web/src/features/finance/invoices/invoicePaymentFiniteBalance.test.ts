import { expect, it } from 'vitest';
import {
  invoicePaymentAdditions,
  invoicePaymentProblem,
  type PaymentTarget,
} from './invoicePayments';

const first = {
  invoice: {
    id: 'a',
    number: 'A',
    direction: 'outgoing',
    own_company_id: 'own',
    counterparty_id: 'party',
    currency: 'RUB',
    archived: false,
  },
  outstanding_minor: 12000,
} as PaymentTarget;
const second = { ...first, invoice: { ...first.invoice, id: 'b', number: 'B' } };

it('отклоняет все неконечные остатки с той же локализованной проблемой, что и ноль', () => {
  for (const locale of ['ru', 'en'] as const) {
    const zeroProblem = invoicePaymentProblem([{ ...first, outstanding_minor: 0 }], locale);
    expect(zeroProblem).toBeTruthy();
    for (const balance of [NaN, Infinity, -Infinity]) {
      const invalid = { ...second, outstanding_minor: balance };
      expect(invoicePaymentProblem([{ ...first, outstanding_minor: balance }], locale)).toBe(
        zeroProblem,
      );
      expect(invoicePaymentProblem([first, invalid], locale)).toBe(zeroProblem);
      expect(() =>
        invoicePaymentAdditions([first, invalid], { a: '1', b: '1' }, 1000, locale),
      ).toThrow(zeroProblem);
    }
  }
});

it('сохраняет приоритет выборки и лимита, проверки архивных счетов и сторон', () => {
  const zeroProblem = invoicePaymentProblem([{ ...first, outstanding_minor: 0 }]);
  const emptyProblem = invoicePaymentProblem([]);
  const limitProblem = invoicePaymentProblem(Array.from({ length: 101 }, () => first));
  expect(emptyProblem).toBeTruthy();
  expect(limitProblem).toBeTruthy();
  expect(emptyProblem).not.toBe(limitProblem);
  expect(limitProblem).not.toBe(zeroProblem);
  expect(
    invoicePaymentProblem(
      Array.from({ length: 101 }, () => ({ ...first, outstanding_minor: NaN })),
    ),
  ).toBe(limitProblem);
  expect(
    invoicePaymentProblem([first, { ...second, invoice: { ...second.invoice, archived: true } }]),
  ).toBe(zeroProblem);
  for (const change of [
    { direction: 'incoming' as const },
    { own_company_id: 'other' },
    { counterparty_id: 'other' },
    { currency: 'USD' },
  ]) {
    const incompatible = { ...second, invoice: { ...second.invoice, ...change } };
    const partiesProblem = invoicePaymentProblem([first, incompatible]);
    expect(partiesProblem).toBeTruthy();
    expect(partiesProblem).not.toBe(zeroProblem);
    expect(invoicePaymentProblem([first, { ...incompatible, outstanding_minor: NaN }])).toBe(
      zeroProblem,
    );
  }
  expect(invoicePaymentProblem([first, second])).toBeUndefined();
  expect(invoicePaymentAdditions([first, second], { a: '1', b: '2' }, 300)).toEqual([
    { invoice_id: 'a', amount_minor: 100 },
    { invoice_id: 'b', amount_minor: 200 },
  ]);
});
