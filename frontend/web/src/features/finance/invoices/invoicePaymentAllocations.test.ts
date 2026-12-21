import { beforeEach, expect, it, vi } from 'vitest';
import { api, type PaymentDetails } from '../../../shared/api/bff';
import type { Session } from '../../../shared/api/session';
import { translate } from '../../../../../shared/i18n/catalog';
import { saveInvoicePayments } from './invoicePayments';

vi.mock('../../../shared/api/bff', () => ({ api: vi.fn() }));

const session = {} as Session;
const paymentFields = {
  id: 'payment',
  kind: 'receipt' as const,
  number: 'П-17',
  payment_date: '2026-10-30',
  own_company_id: 'own',
  counterparty_id: 'party',
  own_bank_account_id: 'own-bank',
  counterparty_bank_account_id: 'party-bank',
  currency: 'RUB',
  amount_minor: 10000,
  purpose: 'Оплата счетов',
  note: 'Примечание к платежу',
  archived: false,
};

function paymentDetails(allocations: PaymentDetails['allocations']): PaymentDetails {
  return { payment: { ...paymentFields, revision: 7 }, allocations } as PaymentDetails;
}

beforeEach(() => vi.mocked(api).mockReset());

it('суммирует повторные счета в порядке первого появления и сохраняет входные строки', async () => {
  const details = paymentDetails([
    Object.freeze({ invoice_id: '2', amount_minor: 1000 }),
    Object.freeze({ invoice_id: '1', amount_minor: 500 }),
    Object.freeze({ invoice_id: '2', amount_minor: 200 }),
  ]);
  const additions = [
    Object.freeze({ invoice_id: '9', amount_minor: 300 }),
    Object.freeze({ invoice_id: '2', amount_minor: 400 }),
    Object.freeze({ invoice_id: '3', amount_minor: 800 }),
    Object.freeze({ invoice_id: '9', amount_minor: 600 }),
    Object.freeze({ invoice_id: '2', amount_minor: 700 }),
  ];
  Object.freeze(details.allocations);
  Object.freeze(additions);

  await saveInvoicePayments(details, additions, session);

  expect(api).toHaveBeenCalledExactlyOnceWith('/api/v1/payments/save', session, {
    ...paymentFields,
    expected_revision: 7,
    allocations: [
      { invoice_id: '2', amount_minor: 2300 },
      { invoice_id: '1', amount_minor: 500 },
      { invoice_id: '9', amount_minor: 900 },
      { invoice_id: '3', amount_minor: 800 },
    ],
  });
});

it('сохраняет ровно 100 итоговых строк одним запросом с исходной редакцией', async () => {
  const existing = Array.from({ length: 99 }, (_, index) => ({
    invoice_id: `invoice-${index}`,
    amount_minor: 1,
  }));
  const additions = Array.from({ length: 101 }, () => ({ invoice_id: 'new', amount_minor: 2 }));

  await saveInvoicePayments(paymentDetails(existing), additions, session);

  expect(api).toHaveBeenCalledExactlyOnceWith('/api/v1/payments/save', session, {
    ...paymentFields,
    expected_revision: 7,
    allocations: [...existing, { invoice_id: 'new', amount_minor: 202 }],
  });
});

it.each(['ru', 'en'] as const)('возвращает ошибку для 101 строки в локали %s', async (locale) => {
  const existing = Array.from({ length: 100 }, (_, index) => ({
    invoice_id: `invoice-${index}`,
    amount_minor: 1,
  }));

  await expect(
    saveInvoicePayments(
      paymentDetails(existing),
      [{ invoice_id: 'new', amount_minor: 1 }],
      session,
      locale,
    ),
  ).rejects.toThrow(new Error(translate(locale, 'payment.invoiceLimit')));
  expect(api).not.toHaveBeenCalled();
});
