import { afterEach, expect, it, vi } from 'vitest';
import { interfaceText } from '../localization/interfaceText';
import { registryDataRevision } from './dataInvalidation';
import { ApiError, request } from './http';

const path = '/api/v1/shipments/create';

function mockResponse(body: unknown, init?: ResponseInit) {
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(body), init)),
  );
}

afterEach(() => vi.unstubAllGlobals());

it.each([
  ['пустое', { message: '' }],
  ['пробельное', { message: ' \n\t ' }],
  ['отсутствующее', {}],
  ['нестроковое', { message: 42 }],
])('заменяет %s сообщение локализованным текстом', async (_label, payload) => {
  mockResponse(
    { ...payload, error: 'invalid_shipment' },
    { status: 400, headers: { 'X-Trace-Id': 'request-400' } },
  );
  const revision = registryDataRevision();
  const result = request(path, undefined, { quantity: 2 });

  await expect(result).rejects.toBeInstanceOf(ApiError);
  await expect(result).rejects.toMatchObject({
    message: interfaceText('errors.request'),
    status: 400,
    code: 'invalid_shipment',
    traceId: 'request-400',
  });
  expect(registryDataRevision()).toBe(revision);
});

it('сохраняет содержательное сообщение дословно', async () => {
  const message = '  Укажите количество.\n';
  mockResponse({ message }, { status: 400 });

  await expect(request(path, undefined, {})).rejects.toMatchObject({ message });
});

it('возвращает результат успешной записи и обновляет ревизию реестра', async () => {
  const shipment = { id: 12, message: ' ' };
  mockResponse(shipment, { status: 201 });
  const revision = registryDataRevision();

  await expect(request(path, undefined, { quantity: 2 })).resolves.toEqual(shipment);
  expect(registryDataRevision()).toBe(revision + 1);
});
