import { afterEach, expect, it, vi } from 'vitest';
import { isDataMutation, registryDataRevision } from './dataInvalidation';
import { request } from './http';

afterEach(() => vi.unstubAllGlobals());

it('распознаёт операции записи до параметров и фрагмента', () => {
  for (const path of [
    '/api/v1/invoices/save?draft=1',
    '/api/v1/counterparties/set-archived#section',
    '/api/v1/invoices/save?draft=1#section',
    '/api/v1/counterparties/set-archived#section?draft=1',
  ]) {
    expect(isDataMutation(path)).toBe(true);
  }
  for (const operation of [
    'save',
    'create',
    'update',
    'set',
    'set-archived',
    'add',
    'remove',
    'delete',
    'add-service-charge',
    'detach-service-charge',
  ]) {
    expect(isDataMutation(`/api/v1/invoices/${operation}?draft=1`)).toBe(true);
  }
  for (const path of [
    '/api/v1/invoices/list?next=/save',
    '/api/v1/invoices/list#/save',
    '/api/preferences/save?draft=1',
    'https://example.com/api/v1/invoices/save?draft=1',
    '/api/v1/invoices/unknown?next=/save',
  ]) {
    expect(isDataMutation(path)).toBe(false);
  }
});

it('обновляет ревизию после успешной записи с параметрами, но не после ошибки', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(new Response('{}', { status: 200 }))
    .mockResolvedValueOnce(new Response('{}', { status: 409 }));
  vi.stubGlobal('fetch', fetchMock);
  const before = registryDataRevision();
  await request('/api/v1/invoices/save?draft=1', undefined, {});
  expect(registryDataRevision()).toBe(before + 1);
  await expect(
    request('/api/v1/counterparties/set-archived#section', undefined, {}),
  ).rejects.toThrow();
  expect(registryDataRevision()).toBe(before + 1);
  expect(fetchMock).toHaveBeenCalledTimes(2);
});
