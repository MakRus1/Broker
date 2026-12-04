import type { InvoiceDirection, InvoicePaymentStatus } from '../../../shared/api/bff';
export const invoicePaymentStatusLabel: Record<InvoicePaymentStatus, string> = {
  unpaid: 'Не оплачен',
  partial: 'Частично оплачен',
  paid: 'Оплачен',
};
export const invoiceRegistry = (direction: InvoiceDirection) => `/${direction}-invoices`;
export const invoiceTitle = (direction: InvoiceDirection) =>
  direction === 'incoming' ? 'Входящие счета' : 'Исходящие счета';
