import {
  api,
  type SaveInvoiceRequest,
  type ServiceCharge,
  type InvoiceDetails,
  type ServiceChargeInvoice,
} from '../../../shared/api/bff';
import { interfaceText } from '../../../shared/localization/interfaceText';
import { translate, type Locale } from '../../../../../shared/i18n/catalog';
import type { Session } from '../../../shared/api/session';
import type { ServiceInvoiceSelection } from './ServiceInvoiceActions';

// Выбранная услуга с её счётом и названием контрагента из BFF.
export type SelectableCharge = ServiceCharge & {
  invoice?: ServiceChargeInvoice;
  counterparty_name?: string;
};
export function bulkInvoiceProblem(
  items: SelectableCharge[],
  locale: Locale = 'ru',
): string | undefined {
  if (!items.length) return translate(locale, 'bulk.selectCharges');
  if (items.length > 500) return translate(locale, 'bulk.chargeLimit');
  const first = items[0];
  let hasDifferentDetails = false;
  for (const item of items) {
    if (item.archived || item.invoice) return translate(locale, 'bulk.uninvoicedCharges');
    if (
      !hasDifferentDetails &&
      (item.direction !== first.direction ||
        item.counterparty_id !== first.counterparty_id ||
        item.contract_id !== first.contract_id ||
        item.invoice_currency !== first.invoice_currency)
    ) {
      hasDifferentDetails = true;
    }
  }
  if (hasDifferentDetails) return translate(locale, 'bulk.sameChargeParties');
}

// Один save проверяет все услуги и редакцию счёта в одной серверной транзакции.
export async function attachBulkInvoice(
  ids: string[],
  selection: ServiceInvoiceSelection,
  session: Session,
): Promise<InvoiceDetails> {
  let body: SaveInvoiceRequest;
  if (selection.kind === 'new') {
    body = { ...selection.body, expected_revision: 0, service_charge_ids: ids };
  } else {
    const current = await api('/api/v1/invoices/get', session, {
      id: selection.invoice.id,
    });
    if (current.invoice.revision !== selection.invoice.revision)
      throw new Error(interfaceText('bulk.invoiceChanged'));
    const invoice = current.invoice;
    body = {
      id: invoice.id,
      direction: invoice.direction,
      number: invoice.number,
      invoice_date: invoice.invoice_date,
      due_date: invoice.due_date,
      own_company_id: invoice.own_company_id,
      counterparty_id: invoice.counterparty_id,
      own_bank_account_id: invoice.own_bank_account_id,
      counterparty_bank_account_id: invoice.counterparty_bank_account_id,
      contract_id: invoice.contract_id,
      currency: invoice.currency,
      note: invoice.note,
      archived: invoice.archived,
      expected_revision: invoice.revision,
      service_charge_ids: [...new Set([...current.charges.map((item) => item.id), ...ids])],
    };
  }
  if (body.service_charge_ids.length > 500)
    throw new Error(interfaceText('bulk.invoiceChargeLimit'));
  try {
    return await api('/api/v1/invoices/save', session, body);
  } catch (error) {
    // Потерянный ответ после commit не должен приводить к повторному созданию счёта.
    try {
      const saved = await api('/api/v1/invoices/get', session, { id: body.id });
      if (!saved.invoice.archived) {
        const savedIds = new Set(saved.charges.map((item) => item.id));
        if (ids.every((id) => savedIds.has(id))) return saved;
      }
    } catch {
      /* Сохраняем исходную ошибку. */
    }
    throw error;
  }
}
