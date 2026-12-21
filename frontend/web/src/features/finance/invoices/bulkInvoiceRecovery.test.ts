import { beforeEach, expect, it, vi } from 'vitest';
import { api, type Invoice, type SaveInvoiceRequest } from '../../../shared/api/bff';
import type { Session } from '../../../shared/api/session';
import { interfaceText } from '../../../shared/localization/interfaceText';
import { attachBulkInvoice } from './bulkInvoices';
import type { ServiceInvoiceSelection } from './ServiceInvoiceActions';

vi.mock('../../../shared/api/bff', () => ({ api: vi.fn() }));

const session = {} as Session;
const invoice = { id: 'invoice', revision: 3, archived: false } as Invoice;
const newSelection: ServiceInvoiceSelection = {
  kind: 'new',
  body: { id: invoice.id } as SaveInvoiceRequest,
};
const existingSelection: ServiceInvoiceSelection = { kind: 'existing', invoice };
const selectedIds = Array.from({ length: 500 }, (_, index) => `charge-${index}`);
const mockedApi = vi.mocked(api);

beforeEach(() => mockedApi.mockReset());

it('подтверждает новый счёт на лимите, читая каждый возвращённый идентификатор один раз', async () => {
  const readId = vi.fn((id: string) => id);
  const saved = {
    invoice,
    charges: [...selectedIds].reverse().map((id) => ({
      get id() {
        return readId(id);
      },
    })),
  };
  mockedApi.mockRejectedValueOnce(new Error('Ответ потерян')).mockResolvedValueOnce(saved as never);

  await expect(attachBulkInvoice(selectedIds, newSelection, session)).resolves.toBe(saved);
  expect(readId).toHaveBeenCalledTimes(saved.charges.length);
  expect(api).toHaveBeenCalledTimes(2);
  expect(api).toHaveBeenNthCalledWith(
    1,
    '/api/v1/invoices/save',
    session,
    expect.objectContaining({ expected_revision: 0, service_charge_ids: selectedIds }),
  );
  expect(api).toHaveBeenNthCalledWith(2, '/api/v1/invoices/get', session, { id: invoice.id });
});

it('подтверждает существующий счёт с дополнительными начислениями после одной записи', async () => {
  const saved = { invoice, charges: [{ id: 'b' }, { id: 'old' }, { id: 'a' }] };
  mockedApi
    .mockResolvedValueOnce({ invoice, charges: [{ id: 'old' }] } as never)
    .mockRejectedValueOnce(new Error('Ответ потерян'))
    .mockResolvedValueOnce(saved as never);

  await expect(attachBulkInvoice(['a', 'b'], existingSelection, session)).resolves.toBe(saved);
  expect(api).toHaveBeenCalledTimes(3);
  expect(api).toHaveBeenNthCalledWith(1, '/api/v1/invoices/get', session, { id: invoice.id });
  expect(api).toHaveBeenNthCalledWith(
    2,
    '/api/v1/invoices/save',
    session,
    expect.objectContaining({ expected_revision: 3, service_charge_ids: ['old', 'a', 'b'] }),
  );
  expect(api).toHaveBeenNthCalledWith(3, '/api/v1/invoices/get', session, { id: invoice.id });
});

it.each(['неполный состав', 'архив', 'ошибка чтения'])(
  'возвращает исходную ошибку сохранения: %s',
  async (scenario) => {
    const failure = new Error('Ответ потерян');
    mockedApi.mockRejectedValueOnce(failure);
    if (scenario === 'ошибка чтения') {
      mockedApi.mockRejectedValueOnce(new Error('Счёт недоступен'));
    } else {
      mockedApi.mockResolvedValueOnce({
        invoice: { ...invoice, archived: scenario === 'архив' },
        charges: scenario === 'архив' ? [{ id: 'a' }, { id: 'b' }] : [{ id: 'a' }, { id: 'old' }],
      } as never);
    }

    await expect(attachBulkInvoice(['a', 'b'], newSelection, session)).rejects.toBe(failure);
    expect(api).toHaveBeenCalledTimes(2);
    expect(api).toHaveBeenNthCalledWith(2, '/api/v1/invoices/get', session, { id: invoice.id });
  },
);

it('отклоняет добавление начислений при изменении редакции существующего счёта', async () => {
  mockedApi.mockResolvedValueOnce({
    invoice: { ...invoice, revision: invoice.revision + 1 },
    charges: [{ id: 'old' }],
  } as never);

  await expect(attachBulkInvoice(['a', 'b'], existingSelection, session)).rejects.toThrow(
    new Error(interfaceText('bulk.invoiceChanged')),
  );
  expect(api).toHaveBeenCalledTimes(1);
  expect(api).toHaveBeenCalledWith('/api/v1/invoices/get', session, { id: invoice.id });
});

it('проверяет лимит нового и существующего счёта до записи', async () => {
  await expect(attachBulkInvoice([...selectedIds, 'extra'], newSelection, session)).rejects.toThrow(
    interfaceText('bulk.invoiceChargeLimit'),
  );
  expect(api).not.toHaveBeenCalled();

  mockedApi.mockResolvedValueOnce({ invoice, charges: [{ id: 'old' }] } as never);
  await expect(attachBulkInvoice(selectedIds, existingSelection, session)).rejects.toThrow(
    interfaceText('bulk.invoiceChargeLimit'),
  );
  expect(api).toHaveBeenCalledTimes(1);
  expect(api).toHaveBeenCalledWith('/api/v1/invoices/get', session, { id: invoice.id });
});
