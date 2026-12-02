import { beforeEach, expect, it, vi } from 'vitest';
import { ApiError, request } from '../api/http';
import { type Session } from '../api/session';
import { cachedReferenceName, loadReferenceNames } from './referenceNames';
vi.mock('../api/http', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/http')>()),
  request: vi.fn(),
}));
vi.mock('../../features/localization/Localization', () => ({
  useLocalization: () => ({ translate: (key: string) => key }),
}));
beforeEach(() => {
  vi.mocked(request).mockReset();
});

it('читает имена пачками по id и не повторяет запрос для известных записей', async () => {
  const session = {} as Session;
  const ids = Array.from({ length: 101 }, (_, index) => `party-${index}`);
  vi.mocked(request).mockImplementation(async (...args: unknown[]) => {
    const body = args[2] as { filters: { values: string[] }[] };
    return {
      items: body.filters[0].values
        .filter((id) => id !== 'party-1')
        .map((id) => ({ id, name: `Имя ${id}` })),
    };
  });
  await loadReferenceNames(session, 'counterparties', [...ids, null, 'party-0']);
  expect(request).toHaveBeenCalledTimes(2);
  expect(vi.mocked(request).mock.calls[0]).toEqual([
    '/api/v1/counterparties/list',
    session,
    { filters: [{ field: 'id', values: ids.slice(0, 100) }], limit: 100 },
    undefined,
  ]);
  expect(cachedReferenceName(session, 'counterparties', 'party-100')).toBe('Имя party-100');
  expect(cachedReferenceName(session, 'counterparties', 'party-1')).toBeNull();
  await loadReferenceNames(session, 'counterparties', ['party-0']);
  expect(request).toHaveBeenCalledTimes(2);
});

it('без права на справочник показывает договор недоступным, а прочие ошибки пробрасывает', async () => {
  const session = {} as Session;
  vi.mocked(request).mockRejectedValueOnce(new ApiError(403, 'Нет доступа'));
  await loadReferenceNames(session, 'contracts', ['contract']);
  expect(cachedReferenceName(session, 'contracts', 'contract')).toBeNull();
  vi.mocked(request).mockRejectedValueOnce(new ApiError(503, 'Недоступно'));
  await expect(loadReferenceNames(session, 'contracts', ['other'])).rejects.toThrow('Недоступно');
  expect(cachedReferenceName(session, 'contracts', 'other')).toBeUndefined();
});
