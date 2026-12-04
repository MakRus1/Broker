import type { ReferenceLabel } from '../../../shared/references/referenceLabels';
import type { ServiceCharge } from '../services/serviceCharges';
export type InvoiceDirection = 'incoming' | 'outgoing';
export interface Invoice {
  id: string;
  direction: InvoiceDirection;
  number: string;
  invoice_date: string;
  due_date: string | null;
  own_company_id: string;
  counterparty_id: string;
  own_bank_account_id: string | null;
  counterparty_bank_account_id: string | null;
  contract_id: string | null;
  currency: string;
  note: string | null;
  archived: boolean;
  revision: number;
  net_minor: number;
  vat_minor: number;
  total_minor: number;
}
export type InvoicePaymentStatus = 'unpaid' | 'partial' | 'paid';
export const invoicePaymentStatusLabel: Record<InvoicePaymentStatus, string> = {
  unpaid: 'Не оплачен',
  partial: 'Частично оплачен',
  paid: 'Оплачен',
};
// Строка реестра счетов из BFF: счёт, расчёты по нему и названия сторон.
export interface InvoiceRegistryRow extends Invoice {
  paid_minor: number;
  outstanding_minor: number;
  payment_status: InvoicePaymentStatus;
  overdue_days: number;
  counterparty_name?: string;
  own_company_name?: string;
}
export interface InvoiceDetails {
  invoice: Invoice;
  charges: ServiceCharge[];
  // Подписи ссылок счёта и его услуг из BFF.
  labels?: ReferenceLabel[];
}
export const invoiceRegistry = (direction: InvoiceDirection) => `/${direction}-invoices`;
export const invoiceTitle = (direction: InvoiceDirection) =>
  direction === 'incoming' ? 'Входящие счета' : 'Исходящие счета';

export interface ServiceChargeInvoice {
  read_only: boolean;
  service_charge_id: string;
  invoice_id: string;
  number: string;
  invoice_date: string;
  direction: InvoiceDirection;
}
