import type { PaymentKind, PaymentInvoice } from '../../../shared/api/bff';
export type Allocation = { invoice_id: string; amount_minor: number };
export type InvoiceBalance = PaymentInvoice;
export const paymentBase = (kind: PaymentKind) =>
  kind === 'receipt' ? '/receipts' : '/disbursements';
