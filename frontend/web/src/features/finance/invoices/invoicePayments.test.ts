import { beforeEach, expect, it, vi } from 'vitest';
import {
  automaticInvoiceAmounts,
  invoicePaymentAdditions,
  invoicePaymentProblem,
  loadInvoiceBalance,
  saveInvoicePayments,
  type PaymentTarget,
} from './invoicePayments';
import { api, type PaymentDetails, type PaymentInvoice } from '../../../shared/api/bff';
import type { Session } from '../../../shared/api/session';
vi.mock('../../../shared/api/bff', () => ({ api: vi.fn() }));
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
beforeEach(() => vi.mocked(api).mockReset());
it('распределяет доступный остаток по порядку, включая частичную оплату', () => {
  expect(automaticInvoiceAmounts([first, second], 15000)).toEqual({ a: '120,00', b: '30,00' });
  expect(automaticInvoiceAmounts([first, second], 5000)).toEqual({ a: '50,00', b: '0,00' });
});
it('не объединяет несовместимые стороны, валюты и направления', () => {
  expect(invoicePaymentProblem([first, second])).toBeUndefined();
  for (const change of [
    { own_company_id: 'other' },
    { counterparty_id: 'other' },
    { currency: 'USD' },
    { direction: 'incoming' },
    { archived: true },
  ])
    expect(
      invoicePaymentProblem([
        first,
        { ...second, invoice: { ...second.invoice, ...change } } as PaymentTarget,
      ]),
    ).toBeTruthy();
  expect(invoicePaymentProblem([{ ...first, outstanding_minor: 0 }])).toBeTruthy();
});
it('разрешает ноль для отдельного счёта и запрещает превышения и пустой ввод', () => {
  expect(invoicePaymentAdditions([first, second], { a: '0', b: '30' }, 5000)).toEqual([
    { invoice_id: 'b', amount_minor: 3000 },
  ]);
  for (const amounts of [
    { a: '0', b: '0' },
    { a: '', b: '1' },
    { a: '121', b: '0' },
    { a: '50', b: '50' },
  ])
    expect(() => invoicePaymentAdditions([first, second], amounts, 5000)).toThrow();
});
it('сохраняет прежние распределения, добавляет новые одним запросом с исходной ревизией', async () => {
  const details = {
    payment: { id: 'payment', revision: 3 },
    allocations: [
      { invoice_id: 'old', amount_minor: 500 },
      { invoice_id: 'a', amount_minor: 1000 },
    ],
  } as PaymentDetails;
  await saveInvoicePayments(
    details,
    [
      { invoice_id: 'a', amount_minor: 2000 },
      { invoice_id: 'b', amount_minor: 3000 },
    ],
    {} as Session,
  );
  expect(api).toHaveBeenCalledExactlyOnceWith(
    '/api/v1/payments/save',
    {},
    expect.objectContaining({
      expected_revision: 3,
      allocations: [
        { invoice_id: 'old', amount_minor: 500 },
        { invoice_id: 'a', amount_minor: 3000 },
        { invoice_id: 'b', amount_minor: 3000 },
      ],
    }),
  );
  expect(details.allocations[1].amount_minor).toBe(1000);
});
it('не повторяет сохранение после конфликта редакции', async () => {
  vi.mocked(api).mockRejectedValueOnce(new Error('Платёж изменён'));
  const details = {
    payment: { id: 'payment', revision: 3 },
    allocations: [],
  } as unknown as PaymentDetails;
  await expect(
    saveInvoicePayments(details, [{ invoice_id: 'a', amount_minor: 100 }], {} as Session),
  ).rejects.toThrow('Платёж изменён');
  expect(api).toHaveBeenCalledTimes(1);
});

it('не отправляет запрос при превышении лимита распределений с учётом уже существующих', async () => {
  const details = {
    payment: { id: 'payment', revision: 3 },
    allocations: Array.from({ length: 100 }, (_, index) => ({
      invoice_id: `old-${index}`,
      amount_minor: 1,
    })),
  } as unknown as PaymentDetails;
  await expect(
    saveInvoicePayments(details, [{ invoice_id: 'new', amount_minor: 100 }], {} as Session),
  ).rejects.toThrow('100');
  expect(api).not.toHaveBeenCalled();
});
it('отсекает больше 100 выбранных счетов до открытия распределения', () => {
  expect(
    invoicePaymentProblem(
      Array.from({ length: 101 }, (_, index) => ({
        ...first,
        invoice: { ...first.invoice, id: String(index) },
      })),
    ),
  ).toContain('100');
});

it('распределяет списание по входящим счетам с теми же проверками', async () => {
  const targets = [first, second].map((target) => ({
    ...target,
    invoice: { ...target.invoice, direction: 'incoming' as const },
  }));
  expect(invoicePaymentProblem(targets)).toBeUndefined();
  const additions = invoicePaymentAdditions(
    targets,
    automaticInvoiceAmounts(targets, 15000),
    15000,
  );
  const details = {
    payment: { id: 'disbursement', kind: 'disbursement', revision: 2 },
    allocations: [],
  } as unknown as PaymentDetails;
  await saveInvoicePayments(details, additions, {} as Session);
  expect(api).toHaveBeenCalledExactlyOnceWith(
    '/api/v1/payments/save',
    {},
    expect.objectContaining({
      kind: 'disbursement',
      expected_revision: 2,
      allocations: [
        { invoice_id: 'a', amount_minor: 12000 },
        { invoice_id: 'b', amount_minor: 3000 },
      ],
    }),
  );
});

it('uses English allocation validation without changing amounts or invoice numbers', () => {
  expect(() => invoicePaymentAdditions([first], { a: '999999,00' }, 100, 'en')).toThrow(
    'Invoice #A: enter an amount between zero and the outstanding balance',
  );
  expect(() => invoicePaymentAdditions([first], { a: '10,00' }, 100, 'en')).toThrow(
    'Allocation exceeds the available payment balance',
  );
  expect(invoicePaymentAdditions([first], { a: '1,00' }, 100, 'en')).toEqual([
    { invoice_id: 'a', amount_minor: 100 },
  ]);
});

it('продолжает список оплат по курсору, сохраняет строки и берёт свежий баланс', async () => {
  const session = {} as Session;
  const signal = new AbortController().signal;
  const cursor = { payment_date: '2026-10-30', id: 'p2' };
  const page = {
    invoice: first.invoice,
    payments: [
      { payment: { id: 'p1' }, amount_minor: 100 },
      { payment: { id: 'p2' }, amount_minor: 200 },
    ],
    next_after: cursor,
    paid_minor: 600,
    outstanding_minor: 11400,
  } as PaymentInvoice;
  const last = {
    invoice: first.invoice,
    payments: [
      { payment: { id: 'p2' }, amount_minor: 250 },
      { payment: { id: 'p3' }, amount_minor: 300 },
    ],
    paid_minor: 650,
    outstanding_minor: 11350,
  } as PaymentInvoice;
  vi.mocked(api).mockResolvedValueOnce(page).mockResolvedValueOnce(last);
  const initial = await loadInvoiceBalance(session, 'a', signal);
  expect(vi.mocked(api).mock.calls[0][2]).toEqual({ id: 'a', limit: 50 });
  const result = await loadInvoiceBalance(session, 'a', signal, initial);
  expect(api).toHaveBeenLastCalledWith(
    '/api/v1/payments/invoice-balance',
    session,
    { id: 'a', limit: 50, after: cursor },
    signal,
  );
  expect(result).toEqual({ ...last, payments: [page.payments[0], ...last.payments] });
  expect(result.next_after).toBeUndefined();
});
