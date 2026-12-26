import type { InvoicePrintData } from '../../../../shared/api/bff';
import { interfaceLocale, interfaceText } from '../../../../shared/localization/interfaceText';
import { loadPdfFonts } from '../../../../shared/printing/pdfFonts';
import { createInvoicePdf } from './invoicePdf';
export async function invoicePdfDocument(data: InvoicePrintData) {
  return createInvoicePdf(data, await loadPdfFonts(), interfaceLocale());
}
export function invoicePdfFilename(data: Pick<InvoicePrintData, 'invoice'>) {
  const cleaned = data.invoice.number.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_');
  let number = cleaned.slice(0, 100);
  const last = number.charCodeAt(number.length - 1);
  const next = cleaned.charCodeAt(number.length);
  if (last >= 0xd800 && last <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) {
    number = number.slice(0, -1);
  }
  return `${interfaceText('print.invoicePrefix')}_${number}_${data.invoice.invoice_date}.pdf`;
}
export async function downloadInvoicePdf(data: InvoicePrintData) {
  const doc = await invoicePdfDocument(data);
  doc.save(invoicePdfFilename(data));
}
