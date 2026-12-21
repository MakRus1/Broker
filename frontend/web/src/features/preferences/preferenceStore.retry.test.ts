import type { Preference } from '../../shared/api/bff';
import { afterEach, expect, it, vi } from 'vitest';
import { PreferenceStore, type PreferenceTransport } from './preferenceStore';

const legacyKey = (key: string) => `broker:registry:author:${key}`;
const entry = (key: string, value: unknown, revision: number): Preference => ({
  key,
  value: { value },
  revision,
});

function setup(initial: Preference[], remote: Preference[]) {
  vi.useFakeTimers();
  const list = vi.fn(async () => remote);
  const save = vi.fn<PreferenceTransport['save']>(async (key, value, revision) =>
    entry(key, value.value, revision + 1),
  );
  const store = new PreferenceStore(
    'actor',
    'author',
    'org',
    { list, save },
    initial,
    undefined,
    false,
    { reset: ['роль'] },
  );
  return { store, list, save };
}

afterEach(() => vi.useRealTimers());

it.each([64, 128])(
  'линейно сопоставляет %i ожидающих ключей в обоих порядках ответа',
  async (size) => {
    const keys = Array.from({ length: size }, (_, index) => `columns-${index}`);
    const initial = keys.map((key) => entry(key, ['старое'], 4));
    const remote = [...keys.map((key) => entry(`other-${key}`, ['другой реестр'], 1)), ...initial];

    for (const rows of [remote, [...remote].reverse()]) {
      let keyReads = 0;
      const countedRows = rows.map((row) => ({
        ...row,
        get key() {
          keyReads++;
          return row.key;
        },
      }));
      const { store, save } = setup(initial, countedRows);
      for (const key of keys) store.set(legacyKey(key), ['новое']);

      await store.retry();

      // Считаем обращения к ключам ответа, включая обновление хранилища.
      expect(keyReads).toBeLessThanOrEqual(6 * rows.length);
      expect(save.mock.calls).toEqual(keys.map((key) => [key, { value: ['новое'] }, 4]));
      for (const key of keys) {
        expect(store.read(legacyKey(key))).toEqual(['новое']);
        expect(store.hasPending(legacyKey(key))).toBe(false);
      }
      expect(store.error).toBe('');
      store.dispose();
    }
  },
);

it.each([false, true])(
  'восстанавливает смешанный набор после сетевого сбоя (конфликт: %s)',
  async (conflict) => {
    const initial = [
      entry('columns', ['старое'], 4),
      entry('sort', ['старое'], 5),
      entry('filter', ['старое'], 6),
      entry('reset', ['личное'], 7),
    ];
    const filter = conflict ? ['серверное'] : ['локальное'];
    const { store, list, save } = setup(initial, [
      entry('filter', filter, 7),
      entry('reset', ['личное'], 7),
      entry('sort', ['совпало'], 6),
      entry('columns', ['старое'], 4),
    ]);
    list.mockRejectedValueOnce(new Error('Сеть недоступна'));
    store.set(legacyKey('columns'), ['новое']);
    store.set(legacyKey('sort'), ['совпало']);
    store.set(legacyKey('filter'), ['локальное']);
    store.reset(legacyKey('reset'));
    store.set(legacyKey('new'), ['новый ключ']);

    await store.retry();

    expect(store.error).toBe('preferences.retryLater');
    expect(save).not.toHaveBeenCalled();
    for (const key of ['columns', 'sort', 'filter', 'reset', 'new']) {
      expect(store.hasPending(legacyKey(key))).toBe(true);
    }

    await store.retry();
    await vi.runAllTimersAsync();

    expect(save.mock.calls).toEqual([
      ['columns', { value: ['новое'] }, 4],
      ['reset', { value: null }, 7],
      ['new', { value: ['новый ключ'] }, 0],
    ]);
    expect(store.read(legacyKey('columns'))).toEqual(['новое']);
    expect(store.read(legacyKey('sort'))).toEqual(['совпало']);
    expect(store.read(legacyKey('filter'))).toEqual(filter);
    expect(store.read(legacyKey('new'))).toEqual(['новый ключ']);
    expect(store.readPersonal(legacyKey('reset'))).toBeNull();
    expect(store.read(legacyKey('reset'))).toEqual(['роль']);
    expect(store.source(legacyKey('reset'))).toBe('role');
    for (const key of ['columns', 'sort', 'filter', 'reset', 'new']) {
      expect(store.hasPending(legacyKey(key))).toBe(false);
    }
    expect(store.error).toBe(conflict ? 'preferences.remoteConflict' : '');
    store.dispose();
  },
);
