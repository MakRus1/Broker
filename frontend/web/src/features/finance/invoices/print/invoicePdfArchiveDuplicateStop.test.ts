import { expect, it, vi } from 'vitest';
import { api, type Invoice } from '../../../../shared/api/bff';
import type { Session } from '../../../../shared/api/session';
import { interfaceText } from '../../../../shared/localization/interfaceText';
import { buildInvoiceArchive, maxArchiveInvoices } from './invoicePdfArchive';

vi.mock('../../../../shared/api/bff', () => ({ api: vi.fn() }));

it('останавливается на первом повторе, не читая хвост и не начиная обработку', async () => {
  const readFirst = vi.fn(() => 'first');
  const readSecond = vi.fn(() => 'second');
  const readDuplicate = vi.fn(() => 'first');
  const readTail = vi.fn(() => 'tail');
  const invoices = [readFirst, readSecond, readDuplicate, readTail].map(
    (readId) =>
      ({
        get id() {
          return readId();
        },
        number: 'ИС-1',
        invoice_date: '2026-11-01',
        direction: 'outgoing',
        revision: 3,
      }) as Invoice,
  );
  const renderPdf = vi.fn(async () => new Uint8Array());
  const progress = vi.fn();

  await expect(
    buildInvoiceArchive(invoices, {} as Session, new AbortController().signal, progress, renderPdf),
  ).rejects.toThrow(interfaceText('print.duplicates'));

  expect(readFirst).toHaveBeenCalledTimes(1);
  expect(readSecond).toHaveBeenCalledTimes(1);
  expect(readDuplicate).toHaveBeenCalledTimes(1);
  expect(readTail).not.toHaveBeenCalled();
  expect(api).not.toHaveBeenCalled();
  expect(renderPdf).not.toHaveBeenCalled();
  expect(progress).not.toHaveBeenCalled();
});

it('проверяет пустой список и ограничение количества раньше идентификаторов', async () => {
  const readId = vi.fn(() => 'first');
  const invoice = {
    get id() {
      return readId();
    },
  } as Invoice;
  const progress = vi.fn();
  const renderPdf = vi.fn(async () => new Uint8Array());
  const signal = new AbortController().signal;
  const expected = interfaceText('print.selectRange', { max: maxArchiveInvoices });

  await expect(buildInvoiceArchive([], {} as Session, signal, progress, renderPdf)).rejects.toThrow(
    expected,
  );
  await expect(
    buildInvoiceArchive(
      Array.from({ length: maxArchiveInvoices + 1 }, () => invoice),
      {} as Session,
      signal,
      progress,
      renderPdf,
    ),
  ).rejects.toThrow(expected);
  expect(readId).not.toHaveBeenCalled();
  expect(api).not.toHaveBeenCalled();
  expect(renderPdf).not.toHaveBeenCalled();
  expect(progress).not.toHaveBeenCalled();
});
