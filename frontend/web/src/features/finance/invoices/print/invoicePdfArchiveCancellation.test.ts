import { beforeEach, expect, it, vi } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { api, type Invoice, type InvoicePrintData } from '../../../../shared/api/bff';
import type { Session } from '../../../../shared/api/session';
import { interfaceText } from '../../../../shared/localization/interfaceText';
import { buildInvoiceArchive, invoiceArchiveFilename } from './invoicePdfArchive';

vi.mock('../../../../shared/api/bff', () => ({ api: vi.fn() }));

const first = {
  id: 'first',
  number: 'ИС-1',
  invoice_date: '2026-11-01',
  direction: 'outgoing',
  revision: 3,
} as Invoice;
const second = { ...first, id: 'second', number: 'ИС-2' };
const third = { ...first, id: 'third', number: 'ИС-3' };
const invoices = [first, second, third];
const session = {} as Session;
const pdf = new Uint8Array([37, 80, 68, 70]);

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((accept, fail) => {
    resolve = accept;
    reject = fail;
  });
  return { promise, resolve, reject };
}

function nextTurn() {
  return new Promise<void>((resolve) => setTimeout(resolve, 0));
}

beforeEach(() => {
  vi.mocked(api).mockReset();
  vi.mocked(api).mockImplementation(
    async (_path, _session, body) =>
      ({
        invoice: invoices.find((invoice) => invoice.id === (body as { id: string }).id),
      }) as never,
  );
});

it('отмена до начала сохраняет причину и исключает запросы и прогресс', async () => {
  const controller = new AbortController();
  const reason = new Error('Подготовка отменена');
  const progress = vi.fn();
  const render = vi.fn(async () => pdf);
  controller.abort(reason);
  await expect(
    buildInvoiceArchive(invoices, session, controller.signal, progress, render),
  ).rejects.toBe(reason);
  expect(api).not.toHaveBeenCalled();
  expect(render).not.toHaveBeenCalled();
  expect(progress).not.toHaveBeenCalled();
});

it.each(['успех', 'отказ'])('отмена во время второго PDF и поздний %s', async (outcome) => {
  const controller = new AbortController();
  const reason = new Error('Пользователь отменил подготовку');
  const started = deferred<void>();
  const pending = deferred<Uint8Array>();
  const progress = vi.fn();
  const render = vi.fn((data: InvoicePrintData) => {
    if (data.invoice.id === second.id) {
      started.resolve();
      return pending.promise;
    }
    return Promise.resolve(pdf);
  });
  const archive = buildInvoiceArchive(invoices, session, controller.signal, progress, render);
  await started.promise;
  expect(progress.mock.calls).toEqual([[1]]);
  controller.abort(reason);
  await expect(Promise.race([archive, nextTurn()])).rejects.toBe(reason);
  expect(api).toHaveBeenCalledTimes(2);
  expect(render).toHaveBeenCalledTimes(2);
  expect(progress.mock.calls).toEqual([[1]]);

  const retryProgress = vi.fn();
  const retry = await buildInvoiceArchive(
    [third],
    session,
    new AbortController().signal,
    retryProgress,
    async () => pdf,
  );
  expect(retry.ready).toBe(1);
  expect(retry.failures).toEqual([]);
  const files = unzipSync(new Uint8Array(await retry.blob!.arrayBuffer()));
  expect(Object.keys(files)).toEqual([invoiceArchiveFilename(third)]);
  expect(retryProgress.mock.calls).toEqual([[1]]);

  if (outcome === 'успех') pending.resolve(pdf);
  else pending.reject(new Error('Поздняя ошибка PDF'));
  await nextTurn();
  await expect(archive).rejects.toBe(reason);
  expect(api).toHaveBeenCalledTimes(3);
  expect(render).toHaveBeenCalledTimes(2);
  expect(progress.mock.calls).toEqual([[1]]);
  expect(retryProgress.mock.calls).toEqual([[1]]);
});

it('учитывает отмену внутри запуска генератора до возврата промиса', async () => {
  const controller = new AbortController();
  const reason = new Error('Отмена при запуске');
  const pending = deferred<Uint8Array>();
  const progress = vi.fn();
  const archive = buildInvoiceArchive(invoices, session, controller.signal, progress, () => {
    controller.abort(reason);
    return pending.promise;
  });
  await expect(Promise.race([archive, nextTurn()])).rejects.toBe(reason);
  pending.reject(new Error('Ошибка после отмены'));
  await nextTurn();
  expect(api).toHaveBeenCalledTimes(1);
  expect(progress).not.toHaveBeenCalled();
});

it('без отмены сохраняет порядок PDF, прогресс и отчёт об ошибке генератора', async () => {
  const controller = new AbortController();
  const progress = vi.fn();
  const order: string[] = [];
  const result = await buildInvoiceArchive(
    invoices,
    session,
    controller.signal,
    progress,
    async (data) => {
      order.push(data.invoice.id);
      if (data.invoice.id === second.id) throw new Error('Ошибка формирования PDF');
      return pdf;
    },
  );
  controller.abort();
  expect(order).toEqual([first.id, second.id, third.id]);
  expect(progress.mock.calls).toEqual([[1], [2], [3]]);
  expect(result.ready).toBe(2);
  expect(result.failures).toEqual([
    { id: second.id, number: second.number, message: 'Ошибка формирования PDF' },
  ]);
  const files = unzipSync(new Uint8Array(await result.blob!.arrayBuffer()));
  expect(Object.keys(files)).toEqual([
    invoiceArchiveFilename(first),
    invoiceArchiveFilename(third),
    'Ошибки.txt',
  ]);
  expect(strFromU8(files['Ошибки.txt'])).toContain('Ошибка формирования PDF');
});

it('отклоняет входящий счёт и несовпадение редакции без создания пустого ZIP', async () => {
  const incoming = { ...first, direction: 'incoming' } as Invoice;
  const outdated = { ...second, revision: second.revision + 1 };
  const signal = new AbortController().signal;
  const progress = vi.fn();
  const render = vi.fn(async () => pdf);
  const result = await buildInvoiceArchive([incoming, outdated], session, signal, progress, render);
  expect(api).toHaveBeenCalledTimes(1);
  expect(api).toHaveBeenCalledWith(
    '/api/v1/invoices/print-data',
    session,
    { id: outdated.id, revision: outdated.revision },
    signal,
  );
  expect(render).not.toHaveBeenCalled();
  expect(progress.mock.calls).toEqual([[1], [2]]);
  expect(result.ready).toBe(0);
  expect(result.blob).toBeUndefined();
  expect(result.failures).toEqual([
    { id: incoming.id, number: incoming.number, message: interfaceText('print.outgoingOnly') },
    { id: outdated.id, number: outdated.number, message: interfaceText('print.revisionChanged') },
  ]);
});

it('не создаёт ZIP при отказе всех генераторов PDF', async () => {
  const progress = vi.fn();
  const render = vi.fn(async () => {
    throw new Error('Ошибка формирования PDF');
  });
  const result = await buildInvoiceArchive(
    invoices,
    session,
    new AbortController().signal,
    progress,
    render,
  );
  expect(render).toHaveBeenCalledTimes(3);
  expect(progress.mock.calls).toEqual([[1], [2], [3]]);
  expect(result.ready).toBe(0);
  expect(result.blob).toBeUndefined();
  expect(result.failures).toEqual(
    invoices.map(({ id, number }) => ({ id, number, message: 'Ошибка формирования PDF' })),
  );
});

function makeInvoices(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    ...first,
    id: `invoice-${index}`,
    number: `ИС-${index + 1}`,
  }));
}

it('принимает ровно 100 счетов и сохраняет порядок всех файлов и прогресса', async () => {
  const batch = makeInvoices(100);
  vi.mocked(api).mockImplementation(
    async (_path, _session, body) =>
      ({
        invoice: batch.find((invoice) => invoice.id === (body as { id: string }).id),
      }) as never,
  );
  const progress = vi.fn();
  const render = vi.fn(async () => pdf);
  const result = await buildInvoiceArchive(
    batch,
    session,
    new AbortController().signal,
    progress,
    render,
  );
  expect(api).toHaveBeenCalledTimes(100);
  expect(render).toHaveBeenCalledTimes(100);
  expect(progress.mock.calls).toEqual(batch.map((_, index) => [index + 1]));
  expect(result.ready).toBe(100);
  expect(result.failures).toEqual([]);
  const files = unzipSync(new Uint8Array(await result.blob!.arrayBuffer()));
  expect(Object.keys(files)).toEqual(batch.map(invoiceArchiveFilename));
});

it('отклоняет 101 счёт до запросов и формирования PDF', async () => {
  const signal = new AbortController().signal;
  const progress = vi.fn();
  const render = vi.fn(async () => pdf);
  await expect(
    buildInvoiceArchive(makeInvoices(101), session, signal, progress, render),
  ).rejects.toThrow(interfaceText('print.selectRange', { max: 100 }));
  expect(api).not.toHaveBeenCalled();
  expect(render).not.toHaveBeenCalled();
  expect(progress).not.toHaveBeenCalled();
});

it('принимает суммарно 50 МиБ PDF и отклоняет превышение на один байт', async () => {
  const half = new Uint8Array(25 * 1024 * 1024);
  const progress = vi.fn();
  const render = vi.fn(async (data: InvoicePrintData) =>
    data.invoice.id === third.id ? new Uint8Array(1) : half,
  );
  const result = await buildInvoiceArchive(
    invoices,
    session,
    new AbortController().signal,
    progress,
    render,
  );
  expect(render).toHaveBeenCalledTimes(3);
  expect(progress.mock.calls).toEqual([[1], [2], [3]]);
  expect(result.ready).toBe(2);
  expect(result.failures).toEqual([
    { id: third.id, number: third.number, message: interfaceText('print.archiveLimit') },
  ]);
  expect(result.blob?.type).toBe('application/zip');
  expect(result.blob!.size).toBeGreaterThan(50 * 1024 * 1024);
});
