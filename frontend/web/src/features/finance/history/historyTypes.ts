import { translate, type Locale, type MessageKey } from '../../../../../shared/i18n/catalog';
import type { ChangeEvent } from '../../../shared/ui/record/ChangeHistory';
import type { HistoryValueFormat } from '../../../shared/ui/record/HistoryChanges';
import { registryValueLabel } from '../../registry/registryLabels';
export type HistoryKind = 'service-charges' | 'invoices' | 'payments';
export type HistoryEntity = 'service_charge' | 'invoice' | 'payment';

export const historyEntities = {
  'service-charges': 'service_charge',
  invoices: 'invoice',
  payments: 'payment',
} as const satisfies Record<HistoryKind, HistoryEntity>;

const entityKeys = {
  service_charge: 'entity.serviceCharge',
  invoice: 'history.invoice',
  payment: 'registryField.payment',
} satisfies Record<HistoryEntity, MessageKey>;
export const historyEntityLabel = (entity: HistoryEntity): MessageKey => entityKeys[entity];

/** Подписи полей финансовых документов; номер и валюта зависят от документа. */
export function financialHistoryFields(kind: HistoryKind): Readonly<Record<string, MessageKey>> {
  return {
    label_id: 'registryField.label_name',
    direction: 'registryField.direction',
    counterparty_id: 'registryField.counterparty_id',
    contract_id: 'registryField.contract_id',
    shipment_id: 'registryField.shipment_id',
    transportation_id: 'registryValue.unit.transportation',
    quantity_milli: 'history.field.quantity_milli',
    unit: 'registryField.unit',
    price_minor: 'history.field.price_minor',
    currency: kind === 'service-charges' ? 'finance.serviceCurrency' : 'registryField.currency',
    service_date: 'registryField.service_date',
    invoice_currency: 'finance.invoiceCurrency',
    'invoice_rate.rate_millionths': 'history.field.invoice_rate.rate_millionths',
    'invoice_rate.date': 'history.field.invoice_rate.date',
    'invoice_rate.source': 'history.field.invoice_rate.source',
    price_mode: 'finance.priceMode',
    vat_mode: 'registryField.vat_mode',
    vat_rate_basis_points: 'registryValue.vat_mode.rate',
    net_minor: 'finance.net',
    vat_minor: 'registryField.vat_mode',
    total_minor: 'registryField.total_minor',
    invoice_net_minor: 'history.field.invoice_net_minor',
    invoice_vat_minor: 'history.field.invoice_vat_minor',
    invoice_total_minor: 'history.field.invoice_total_minor',
    note: 'shipment.note',
    archived: 'filter.archived',
    number: kind === 'invoices' ? 'registryField.invoiceNumber' : 'registryField.paymentNumber',
    invoice_date: 'registryField.invoice_date',
    due_date: 'registryField.due_date',
    own_company_id: 'forms.ownLegalEntityLabel',
    own_bank_account_id: 'history.field.own_bank_account_id',
    counterparty_bank_account_id: 'history.field.counterparty_bank_account_id',
    kind: 'history.field.kind',
    payment_date: 'registryField.payment_date',
    amount_minor: 'registryField.amount',
    purpose: 'forms.paymentPurpose',
    included: 'history.field.charges',
    invoice: 'history.invoice',
    allocation: 'history.field.allocation',
  };
}

/** Подписи кодов Finance и ставка НДС в процентах; остальное — общим форматом. */
export const financialHistoryFormat: HistoryValueFormat = (change, values, locale) => {
  if (!values.length) return undefined;
  if (change.field === 'vat_rate_basis_points')
    return values
      .map((value) => {
        if (!value || /[^0-9]/.test(value)) return value;
        const basisPoints = Number(value);
        if (basisPoints > 10000) return value;
        return `${(basisPoints / 100).toLocaleString(locale === 'ru' ? 'ru-RU' : 'en-US')}%`;
      })
      .join(', ');
  if (change.kind !== 'code') return undefined;
  return values.map((value) => codeLabel(change.field, value, locale)).join(', ');
};

function codeLabel(field: string, value: string, locale: Locale): string {
  if (field === 'direction' && (value === 'incoming' || value === 'outgoing'))
    return translate(locale, value === 'incoming' ? 'history.incoming' : 'history.outgoing');
  if (field === 'kind' && (value === 'receipt' || value === 'disbursement'))
    return translate(locale, value === 'receipt' ? 'entity.receipt' : 'entity.disbursement');
  if (field === 'price_mode' && (value === 'net' || value === 'gross'))
    return translate(locale, value === 'net' ? 'finance.net' : 'finance.gross');
  if (field === 'invoice_rate.source') {
    const keys: Record<string, MessageKey> = {
      identity: 'history.identityRate',
      cbr: 'finance.centralBank',
      manual: 'shipment.manual',
    };
    return keys[value] ? translate(locale, keys[value]) : value;
  }
  return registryValueLabel(field, value, locale) ?? value;
}

/** Заголовок события: что произошло с документом или со связью с ним. */
export function financialHistoryTitle(
  event: ChangeEvent,
  kind: HistoryKind,
  locale: Locale,
): string {
  const own = historyEntities[kind];
  const entity = (event.entity ?? own) as HistoryEntity;
  if (entity !== own) {
    const change = event.changes[0];
    const before = change?.before?.length ?? 0;
    const after = change?.after?.length ?? 0;
    if (entity === 'invoice')
      return translate(locale, after ? 'history.invoiceIncluded' : 'history.invoiceExcluded');
    return translate(
      locale,
      !after
        ? 'history.allocationRemoved'
        : before
          ? 'history.allocationChanged'
          : 'history.allocationAdded',
    );
  }
  return translate(locale, 'history.documentTitle', {
    document: translate(locale, entityKeys[entity]),
    action: translate(locale, documentAction(event)),
  });
}

function documentAction(event: ChangeEvent): MessageKey {
  if (event.revision === 1 && event.action.startsWith('create')) return 'history.created';
  const archived = event.changes.find((change) => change.field === 'archived' && !change.subject);
  if (archived?.after?.[0] === 'true') return 'history.archived';
  if (archived?.after?.[0] === 'false' && archived.before) return 'history.restored';
  return 'history.updated';
}
