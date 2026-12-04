import type { ReferenceLabel } from '../../../shared/references/referenceLabels';
import type { ServiceCharge } from '../services/serviceCharges';
import type {
  InvoiceDirection,
  Invoice,
  InvoicePaymentStatus,
  InvoiceRegistryRow,
  InvoiceDetails,
  ServiceChargeInvoice,
} from '../../../shared/api/bff';
export type {
  InvoiceDirection,
  Invoice,
  InvoicePaymentStatus,
  InvoiceRegistryRow,
  InvoiceDetails,
  ServiceChargeInvoice,
};
export const invoicePaymentStatusLabel: Record<InvoicePaymentStatus, string> = {
  unpaid: 'Не оплачен',
  partial: 'Частично оплачен',
  paid: 'Оплачен',
};
export const invoiceRegistry = (direction: InvoiceDirection) => `/${direction}-invoices`;
export const invoiceTitle = (direction: InvoiceDirection) =>
  direction === 'incoming' ? 'Входящие счета' : 'Исходящие счета';
