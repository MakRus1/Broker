import type { PaymentKind, Payment, Invoice } from '../../../shared/api/bff';
export type Allocation = { invoice_id: string; amount_minor: number };
export type InvoiceBalance = {
  payments: { payment: Payment; amount_minor: number }[];
  invoice: Invoice;
  paid_minor: number;
  outstanding_minor: number;
};
export const paymentBase = (kind: PaymentKind) =>
  kind === 'receipt' ? '/receipts' : '/disbursements';
