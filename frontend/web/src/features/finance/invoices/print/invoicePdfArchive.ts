import { api, type Invoice, type InvoicePrintData } from '../../../../shared/api/bff';
import { interfaceText } from '../../../../shared/localization/interfaceText';
import { strToU8, zipSync } from 'fflate';
import type { Session } from '../../../../shared/api/session';
export const maxArchiveInvoices = 100;
export const maxArchiveBytes = 50 * 1024 * 1024;
export type ArchiveFailure = { id: string; number: string; message: string };
export type ArchiveResult = { blob?: Blob; ready: number; failures: ArchiveFailure[] };
export function invoiceArchiveFilename(invoice: Pick<Invoice, 'id' | 'number' | 'invoice_date'>) {
  const sanitized = invoice.number.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_');
  let number = sanitized.slice(0, 70);
  if (/[\uD800-\uDBFF]/.test(number.slice(-1)) && /[\uDC00-\uDFFF]/.test(sanitized.slice(70, 71)))
    number = number.slice(0, -1);
  return `${interfaceText('print.invoicePrefix')}_${number}_${invoice.invoice_date}_${invoice.id}.pdf`;
}
async function render(data: InvoicePrintData) {
  const { invoicePdfDocument } = await import('./downloadInvoicePdf');
  return new Uint8Array((await invoicePdfDocument(data)).output('arraybuffer'));
}
async function waitWithAbort<T>(operation: Promise<T>, signal: AbortSignal) {
  let onAbort: (() => void) | undefined;
  const aborted = new Promise<never>((_, reject) => {
    onAbort = () => reject(signal.reason);
    if (signal.aborted) onAbort();
    else signal.addEventListener('abort', onAbort, { once: true });
  });
  try {
    return await Promise.race([operation, aborted]);
  } finally {
    if (onAbort) signal.removeEventListener('abort', onAbort);
  }
}
export async function buildInvoiceArchive(
  invoices: Invoice[],
  session: Session,
  signal: AbortSignal,
  onProgress: (completed: number) => void,
  renderPdf: (data: InvoicePrintData) => Promise<Uint8Array> = render,
): Promise<ArchiveResult> {
  if (!invoices.length || invoices.length > maxArchiveInvoices)
    throw new Error(interfaceText('print.selectRange', { max: maxArchiveInvoices }));
  const ids = new Set<string>();
  for (const invoice of invoices) {
    const id = invoice.id;
    if (ids.has(id)) throw new Error(interfaceText('print.duplicates'));
    ids.add(id);
  }
  const files: Record<string, Uint8Array> = {};
  const failures: ArchiveFailure[] = [];
  let bytes = 0;
  let ready = 0;
  for (const [index, invoice] of invoices.entries()) {
    signal.throwIfAborted();
    try {
      if (invoice.direction !== 'outgoing') throw new Error(interfaceText('print.outgoingOnly'));
      const data = await waitWithAbort(
        api(
          '/api/v1/invoices/print-data',
          session,
          { id: invoice.id, revision: invoice.revision },
          signal,
        ),
        signal,
      );
      signal.throwIfAborted();
      if (data.invoice.id !== invoice.id || data.invoice.revision !== invoice.revision)
        throw new Error(interfaceText('print.revisionChanged'));
      const pdf = await waitWithAbort(renderPdf(data), signal);
      signal.throwIfAborted();
      if (bytes + pdf.byteLength > maxArchiveBytes)
        throw new Error(interfaceText('print.archiveLimit'));
      bytes += pdf.byteLength;
      files[invoiceArchiveFilename(invoice)] = pdf;
      ready += 1;
    } catch (error) {
      signal.throwIfAborted();
      failures.push({
        id: invoice.id,
        number: invoice.number,
        message: error instanceof Error ? error.message : interfaceText('print.pdfFailed'),
      });
    }
    onProgress(index + 1);
    // Между PDF даём браузеру отрисовать прогресс и обработать отмену.
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  signal.throwIfAborted();
  if (!ready) return { ready, failures };
  if (failures.length)
    files[interfaceText('print.errorFile')] = strToU8(
      failures
        .map((item) =>
          interfaceText('print.errorLine', {
            number: item.number,
            id: item.id,
            message: item.message,
          }),
        )
        .join('\n'),
    );
  // PDF уже сжат генератором; повторное сжатие расходует CPU почти без выигрыша.
  const archive = zipSync(files, { level: 0 });
  return { blob: new Blob([archive], { type: 'application/zip' }), ready, failures };
}
