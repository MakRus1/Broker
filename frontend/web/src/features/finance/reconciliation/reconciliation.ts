import { translate, type Locale } from '../../../../../shared/i18n/catalog';
import { CalendarDate } from '../../../shared/dates/CalendarDate';
import { formatFixed } from '../services/serviceCharges';
import type {
  ReconciliationKind,
  ReconciliationTotal,
  ReconciliationOperation,
  ReferenceLabel,
} from '../../../shared/api/bff';
export const reconciliationLabelKeys = {
  outgoing_invoice: 'forms.outgoingInvoice',
  incoming_invoice: 'forms.incomingInvoice',
  receipt: 'entity.receipt',
  disbursement: 'entity.disbursement',
} as const;
export type Reconciliation = {
  totals: ReconciliationTotal[];
  operations: ReconciliationOperation[];
  // Названия своих компаний операций из BFF.
  labels?: ReferenceLabel[];
};
export type ReconciliationContext = {
  counterparty: string;
  ownCompany: string;
  // Названия своих юрлиц по id: акт показывает текущие имена из справочника.
  ownCompanies: Record<string, string>;
  contract: string;
  from: string;
  to: string;
};
export function reconciliationLink(operation: ReconciliationOperation) {
  const base: Record<ReconciliationKind, string> = {
    outgoing_invoice: 'outgoing-invoices',
    incoming_invoice: 'incoming-invoices',
    receipt: 'receipts',
    disbursement: 'disbursements',
  };
  return `#/${base[operation.kind]}/${operation.id}`;
}
export function reconciliationCsv(
  data: Reconciliation,
  context: ReconciliationContext,
  locale: Locale = 'ru',
) {
  function cell(value: string) {
    const safe = /^[\s]*[=+\-@]/.test(value) ? `'${value}` : value;
    return `"${safe.replaceAll('"', '""')}"`;
  }
  let csv = '\ufeff' + cell(translate(locale, 'forms.reconciliationStatement'));
  function appendRow(row: string[]) {
    csv += '\r\n' + row.map(cell).join(';');
  }
  appendRow([translate(locale, 'registryField.counterparty_id'), context.counterparty]);
  appendRow([translate(locale, 'forms.ownLegalEntity'), context.ownCompany]);
  appendRow([translate(locale, 'registryField.contract_id'), context.contract]);
  appendRow([translate(locale, 'reconciliation.period'), context.from, context.to]);
  appendRow([translate(locale, 'reconciliation.currentState')]);
  appendRow([]);
  appendRow([
    translate(locale, 'registryField.currency'),
    translate(locale, 'forms.date'),
    translate(locale, 'forms.document'),
    translate(locale, 'forms.ownLegalEntity'),
    translate(locale, 'forms.debit'),
    translate(locale, 'forms.credit'),
    translate(locale, 'forms.balance'),
  ]);
  for (const total of data.totals)
    appendRow([
      total.currency,
      '',
      translate(locale, 'forms.openingBalance'),
      '',
      '',
      '',
      formatFixed(total.opening_minor, 2),
    ]);
  for (const item of data.operations)
    appendRow([
      item.currency,
      CalendarDate.fromISO(item.date).toDisplayString(),
      `${translate(locale, reconciliationLabelKeys[item.kind])} № ${item.number}`,
      Object.prototype.hasOwnProperty.call(context.ownCompanies, item.own_company_id)
        ? (context.ownCompanies[item.own_company_id] ?? '')
        : '',
      formatFixed(item.debit_minor, 2),
      formatFixed(item.credit_minor, 2),
      formatFixed(item.balance_minor, 2),
    ]);
  for (const total of data.totals)
    appendRow([
      total.currency,
      '',
      translate(locale, 'reconciliation.turnover'),
      '',
      formatFixed(total.debit_minor, 2),
      formatFixed(total.credit_minor, 2),
      formatFixed(total.closing_minor, 2),
    ]);
  return csv;
}
