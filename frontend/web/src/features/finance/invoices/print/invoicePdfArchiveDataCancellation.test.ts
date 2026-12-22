import { beforeEach, expect, it, vi } from 'vitest';
import { zipSync } from 'fflate';
import { api, type Invoice, type InvoicePrintData } from '../../../../shared/api/bff';
import type { Session } from '../../../../shared/api/session';
import { interfaceText } from '../../../../shared/localization/interfaceText';
import { buildInvoiceArchive } from './invoicePdfArchive';

vi.mock('../../../../shared/api/bff', () => ({ api: vi.fn() }));
vi.mock('fflate', async (importOriginal) => {
  const actual = await importOriginal<typeof import('fflate')>();
  return { ...actual, zipSync: vi.fn(actual.zipSync) };
});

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
  vi.mocked(zipSync).mockClear();
});

it.each([
  { ready: 0, outcome: 'успех' },
  { ready: 0, outcome: 'отказ' },
  { ready: 1, outcome: 'успех' },
  { ready: 1, outcome: 'отказ' },
])(
  'отмена при загрузке данных, готово PDF: $ready, поздний $outcome',
  async ({ ready, outcome }) => {
    const controller = new AbortController();
    const { signal } = controller;
    const add = vi.spyOn(signal, 'addEventListener');
    const remove = vi.spyOn(signal, 'removeEventListener');
    const reason = new Error('Пользователь отменил подготовку');
    const started = deferred<void>();
    const response = deferred<InvoicePrintData>();
    const waiting = ready ? second : first;
    const progress = vi.fn();
    const render = vi.fn(async () => pdf);
    if (ready) vi.mocked(api).mockResolvedValueOnce({ invoice: first } as never);
    vi.mocked(api).mockImplementationOnce(() => {
      started.resolve();
      return response.promise as never;
    });

    const archive = buildInvoiceArchive(invoices, session, signal, progress, render);
    await started.promise;
    expect(api).toHaveBeenLastCalledWith(
      '/api/v1/invoices/print-data',
      session,
      { id: waiting.id, revision: waiting.revision },
      signal,
    );
    expect(progress.mock.calls).toEqual(ready ? [[1]] : []);
    expect(render).toHaveBeenCalledTimes(ready);
    controller.abort(reason);
    await expect(Promise.race([archive, nextTurn()])).rejects.toBe(reason);
    expect(add).toHaveBeenCalled();
    expect(remove.mock.calls).toEqual(add.mock.calls.map(([type, handler]) => [type, handler]));
    expect(api).toHaveBeenCalledTimes(ready + 1);
    expect(render).toHaveBeenCalledTimes(ready);
    expect(progress.mock.calls).toEqual(ready ? [[1]] : []);
    expect(zipSync).not.toHaveBeenCalled();

    if (outcome === 'успех') response.resolve({ invoice: waiting } as InvoicePrintData);
    else response.reject(new Error('Поздняя ошибка загрузки'));
    await nextTurn();
    await expect(archive).rejects.toBe(reason);
    expect(api).toHaveBeenCalledTimes(ready + 1);
    expect(render).toHaveBeenCalledTimes(ready);
    expect(progress.mock.calls).toEqual(ready ? [[1]] : []);
    expect(zipSync).not.toHaveBeenCalled();
  },
);

it('снимает обработчики и продолжает после ошибки запроса и смены ревизии', async () => {
  const signal = new AbortController().signal;
  const add = vi.spyOn(signal, 'addEventListener');
  const remove = vi.spyOn(signal, 'removeEventListener');
  const progress = vi.fn();
  const render = vi.fn(async () => pdf);
  vi.mocked(api)
    .mockRejectedValueOnce(new Error('Ошибка загрузки'))
    .mockResolvedValueOnce({ invoice: { ...second, revision: second.revision + 1 } } as never)
    .mockResolvedValueOnce({ invoice: third } as never);

  const result = await buildInvoiceArchive(invoices, session, signal, progress, render);
  expect(result.ready).toBe(1);
  expect(result.failures).toEqual([
    { id: first.id, number: first.number, message: 'Ошибка загрузки' },
    { id: second.id, number: second.number, message: interfaceText('print.revisionChanged') },
  ]);
  expect(render).toHaveBeenCalledTimes(1);
  expect(render).toHaveBeenCalledWith({ invoice: third });
  expect(progress.mock.calls).toEqual([[1], [2], [3]]);
  expect(zipSync).toHaveBeenCalledTimes(1);
  expect(add).toHaveBeenCalledTimes(4);
  expect(remove.mock.calls).toEqual(add.mock.calls.map(([type, handler]) => [type, handler]));
});
