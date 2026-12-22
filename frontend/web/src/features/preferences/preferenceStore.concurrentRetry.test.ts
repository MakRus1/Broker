import type { Preference } from '../../shared/api/bff';
import { afterEach, expect, it, vi } from 'vitest';
import { PreferenceStore, type PreferenceTransport } from './preferenceStore';

const legacy = (key: string) => `broker:registry:author:${key}`;
const entry = (key: string, value: unknown, revision: number): Preference => ({
  key,
  value: { value },
  revision,
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((accept, fail) => {
    resolve = accept;
    reject = fail;
  });
  return { promise, resolve, reject };
}

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
    clear: () => data.clear(),
    key: (index) => [...data.keys()][index] ?? null,
    get length() {
      return data.size;
    },
  };
}

function setup(initial: Preference[] = [], cache?: Storage) {
  vi.useFakeTimers();
  const list = vi.fn<PreferenceTransport['list']>(async () => initial);
  const save = vi.fn<PreferenceTransport['save']>(async (key, value, revision) =>
    entry(key, value.value, revision + 1),
  );
  const store = new PreferenceStore(
    'actor',
    'author',
    'org',
    { list, save },
    initial,
    cache,
    true,
    {
      columns: ['роль'],
    },
  );
  return { store, list, save };
}

afterEach(() => vi.useRealTimers());

it('все повторы ждут общего чтения и последовательных записей одного ключа', async () => {
  const initial = [entry('columns', ['старое'], 4)];
  const { store, list, save } = setup(initial);
  const read = deferred<Preference[]>();
  const firstSave = deferred<Preference>();
  const resetSave = deferred<Preference>();
  list.mockReturnValueOnce(read.promise);
  save.mockReturnValueOnce(firstSave.promise).mockReturnValueOnce(resetSave.promise);
  const key = legacy('columns');
  const done = vi.fn();
  store.set(key, ['первое']);
  const first = store.retry().then(done);
  const second = store.retry().then(done);
  store.set(key, ['последнее']);
  await vi.advanceTimersByTimeAsync(350);
  expect(list).toHaveBeenCalledOnce();
  expect(save).not.toHaveBeenCalled();
  expect(done).not.toHaveBeenCalled();

  read.resolve(initial);
  await vi.advanceTimersByTimeAsync(0);
  expect(save).toHaveBeenCalledExactlyOnceWith('columns', { value: ['последнее'] }, 4);
  const third = store.retry().then(done);
  store.reset(key);
  await vi.advanceTimersByTimeAsync(350);
  expect(list).toHaveBeenCalledOnce();
  expect(save).toHaveBeenCalledOnce();
  expect(done).not.toHaveBeenCalled();

  firstSave.resolve(entry('columns', ['последнее'], 5));
  await vi.advanceTimersByTimeAsync(0);
  expect(save).toHaveBeenCalledTimes(2);
  expect(save).toHaveBeenLastCalledWith('columns', { value: null }, 5);
  expect(store.hasPending(key)).toBe(true);
  expect(done).not.toHaveBeenCalled();
  resetSave.resolve(entry('columns', null, 6));
  await Promise.all([first, second, third]);
  expect(done).toHaveBeenCalledTimes(3);
  expect(store.readPersonal(key)).toBeNull();
  expect(store.read(key)).toEqual(['роль']);
  expect(store.hasPending(key)).toBe(false);
  expect(store.error).toBe('');

  list.mockResolvedValueOnce([entry('columns', null, 6)]);
  await store.retry();
  await vi.runAllTimersAsync();
  expect(list).toHaveBeenCalledTimes(2);
  expect(save).toHaveBeenCalledTimes(2);
  store.dispose();
});

it('объединяет синхронный повтор из транспорта с исходным чтением и записью', async () => {
  const initial = [entry('sort', 'номер', 4)];
  const { store, list, save } = setup(initial);
  const read = deferred<Preference[]>();
  const writing = deferred<Preference>();
  const done = vi.fn();
  let nested!: Promise<void>;
  list.mockImplementationOnce(() => {
    nested = store.retry().then(done);
    return read.promise;
  });
  save.mockReturnValueOnce(writing.promise);
  const key = legacy('sort');
  store.set(key, 'дата');
  const first = store.retry().then(done);
  expect(list).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(350);
  expect(save).not.toHaveBeenCalled();
  expect(done).not.toHaveBeenCalled();
  read.resolve(initial);
  await vi.advanceTimersByTimeAsync(0);
  expect(save).toHaveBeenCalledExactlyOnceWith('sort', { value: 'дата' }, 4);
  expect(done).not.toHaveBeenCalled();
  writing.resolve(entry('sort', 'дата', 5));
  await Promise.all([first, nested]);
  expect(done).toHaveBeenCalledTimes(2);
  expect(store.hasPending(key)).toBe(false);
  expect(store.read(key)).toBe('дата');
  list.mockResolvedValueOnce([entry('sort', 'дата', 5)]);
  await store.retry();
  expect(list).toHaveBeenCalledTimes(2);
  expect(save).toHaveBeenCalledOnce();
  store.dispose();
});

it('независимо синхронизирует разные экземпляры хранилища', async () => {
  const a = setup();
  const b = setup();
  const read = deferred<Preference[]>();
  a.list.mockReturnValueOnce(read.promise);
  const done = vi.fn();
  const first = a.store.retry().then(done);
  const second = a.store.retry().then(done);
  b.store.set(legacy('sort'), 'по дате');
  await Promise.all([b.store.retry(), b.store.retry()]);
  expect(b.list).toHaveBeenCalledOnce();
  expect(b.save).toHaveBeenCalledExactlyOnceWith('sort', { value: 'по дате' }, 0);
  expect(a.list).toHaveBeenCalledOnce();
  expect(done).not.toHaveBeenCalled();
  read.resolve([]);
  await Promise.all([first, second]);
  expect(done).toHaveBeenCalledTimes(2);
  a.store.dispose();
  b.store.dispose();
});

it.each([false, true])(
  'сверяет смешанные ключи после ошибки чтения, конфликт %s',
  async (conflict) => {
    const initial = [entry('columns', ['личное'], 3), entry('sort', 'старое', 4)];
    const { store, list, save } = setup(initial);
    const read = deferred<Preference[]>();
    list.mockReturnValueOnce(read.promise);
    store.reset(legacy('columns'));
    store.set(legacy('sort'), 'локальное');
    store.set(legacy('filter'), ['совпало']);
    const first = store.retry();
    const second = store.retry();
    read.reject(new Error('Ошибка чтения'));
    await Promise.all([first, second]);
    expect(list).toHaveBeenCalledOnce();
    expect(store.error).toBe('preferences.retryLater');
    expect(save).not.toHaveBeenCalled();
    for (const key of ['columns', 'sort', 'filter']) {
      expect(store.hasPending(legacy(key))).toBe(true);
    }

    const remote = conflict ? 'серверное' : 'локальное';
    list.mockResolvedValueOnce([
      entry('filter', ['совпало'], 1),
      entry('sort', remote, 5),
      entry('columns', ['личное'], 3),
    ]);
    await Promise.all([store.retry(), store.retry()]);
    await vi.runAllTimersAsync();
    expect(list).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenCalledExactlyOnceWith('columns', { value: null }, 3);
    expect(store.read(legacy('columns'))).toEqual(['роль']);
    expect(store.read(legacy('sort'))).toBe(remote);
    expect(store.read(legacy('filter'))).toEqual(['совпало']);
    expect(store.error).toBe(conflict ? 'preferences.remoteConflict' : '');
    for (const key of ['columns', 'sort', 'filter']) {
      expect(store.hasPending(legacy(key))).toBe(false);
    }
    store.dispose();
  },
);

it('после ошибки записи повторно отправляет только несохранённый ключ', async () => {
  const { store, list, save } = setup();
  const failed = deferred<Preference>();
  save.mockReturnValueOnce(failed.promise);
  store.set(legacy('sort'), 'дата');
  store.set(legacy('filter'), 'активные');
  const done = vi.fn();
  const first = store.retry().then(done);
  await vi.advanceTimersByTimeAsync(0);
  const second = store.retry().then(done);
  await vi.advanceTimersByTimeAsync(350);
  expect(list).toHaveBeenCalledOnce();
  expect(done).not.toHaveBeenCalled();
  expect(store.hasPending(legacy('filter'))).toBe(false);
  failed.reject(new Error('Ошибка записи'));
  await Promise.all([first, second]);
  await vi.runAllTimersAsync();
  expect(done).toHaveBeenCalledTimes(2);
  expect(store.error).toBe('preferences.saveFailed');
  expect(store.hasPending(legacy('sort'))).toBe(true);
  expect(save).toHaveBeenCalledTimes(2);

  list.mockResolvedValueOnce([entry('filter', 'активные', 1)]);
  await Promise.all([store.retry(), store.retry()]);
  expect(list).toHaveBeenCalledTimes(2);
  expect(save.mock.calls).toEqual([
    ['sort', { value: 'дата' }, 0],
    ['filter', { value: 'активные' }, 0],
    ['sort', { value: 'дата' }, 0],
  ]);
  expect(store.hasPending(legacy('sort'))).toBe(false);
  expect(store.error).toBe('');
  store.dispose();
});

it('после сбоя чтения автоматически выполняет отложенную запись', async () => {
  const { store, list, save } = setup([entry('sort', 'номер', 4)]);
  const read = deferred<Preference[]>();
  const writing = deferred<Preference>();
  list.mockReturnValueOnce(read.promise);
  save.mockReturnValueOnce(writing.promise);
  const key = legacy('sort');
  store.set(key, 'дата');
  const done = vi.fn();
  const first = store.retry().then(done);
  const second = store.retry().then(done);
  await vi.advanceTimersByTimeAsync(350);
  expect(save).not.toHaveBeenCalled();
  read.reject(new Error('Ошибка чтения'));
  await vi.advanceTimersByTimeAsync(0);
  expect(save).toHaveBeenCalledExactlyOnceWith('sort', { value: 'дата' }, 4);
  expect(done).not.toHaveBeenCalled();
  writing.resolve(entry('sort', 'дата', 5));
  await Promise.all([first, second]);
  expect(done).toHaveBeenCalledTimes(2);
  expect(store.hasPending(key)).toBe(false);
  expect(store.read(key)).toBe('дата');
  list.mockResolvedValueOnce([entry('sort', 'дата', 5)]);
  await store.retry();
  await vi.runAllTimersAsync();
  expect(list).toHaveBeenCalledTimes(2);
  expect(save).toHaveBeenCalledOnce();
  expect(store.error).toBe('');
  store.dispose();
});

it('сохраняет запланированную попытку при ошибке записи до 350 мс', async () => {
  const { store, list, save } = setup([entry('sort', 'номер', 4)]);
  const key = legacy('sort');
  save.mockRejectedValueOnce(new Error('Ошибка записи'));
  store.set(key, 'дата');
  await Promise.all([store.retry(), store.retry()]);
  expect(store.error).toBe('preferences.saveFailed');
  expect(store.hasPending(key)).toBe(true);
  await vi.advanceTimersByTimeAsync(349);
  expect(save).toHaveBeenCalledExactlyOnceWith('sort', { value: 'дата' }, 4);
  await vi.advanceTimersByTimeAsync(1);
  expect(save.mock.calls).toEqual([
    ['sort', { value: 'дата' }, 4],
    ['sort', { value: 'дата' }, 4],
  ]);
  expect(list).toHaveBeenCalledOnce();
  expect(store.hasPending(key)).toBe(false);
  expect(store.read(key)).toBe('дата');
  expect(store.error).toBe('');
  await vi.runAllTimersAsync();
  expect(save).toHaveBeenCalledTimes(2);
  store.dispose();
});

it.each([false, true])(
  'сохраняет подтверждённую ревизию при устаревшем снимке, чтение первым %s',
  async (readFirst) => {
    const initial = [entry('sort', 'номер', 4)];
    const { store, list, save } = setup(initial);
    const writing = deferred<Preference>();
    const read = deferred<Preference[]>();
    save.mockReturnValueOnce(writing.promise);
    list.mockReturnValueOnce(read.promise);
    const key = legacy('sort');
    store.set(key, 'дата');
    await vi.advanceTimersByTimeAsync(350);
    expect(save).toHaveBeenCalledExactlyOnceWith('sort', { value: 'дата' }, 4);
    const done = vi.fn();
    const first = store.retry().then(done);
    const second = store.retry().then(done);
    expect(list).toHaveBeenCalledOnce();
    if (readFirst) {
      read.resolve(initial);
      await vi.advanceTimersByTimeAsync(0);
      expect(done).not.toHaveBeenCalled();
      writing.resolve(entry('sort', 'дата', 5));
    } else {
      writing.resolve(entry('sort', 'дата', 5));
      await vi.advanceTimersByTimeAsync(0);
      expect(store.hasPending(key)).toBe(false);
      expect(done).not.toHaveBeenCalled();
      read.resolve(initial);
    }
    await Promise.all([first, second]);
    expect(done).toHaveBeenCalledTimes(2);
    expect(store.read(key)).toBe('дата');
    expect(store.hasPending(key)).toBe(false);
    expect(store.error).toBe('');
    expect(save).toHaveBeenCalledOnce();
    store.set(key, 'сумма');
    await vi.advanceTimersByTimeAsync(350);
    expect(save).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenLastCalledWith('sort', { value: 'сумма' }, 5);
    store.dispose();
  },
);

it.each([
  { remote: 'сумма', readFirst: true },
  { remote: 'сумма', readFirst: false },
  { remote: 'дата', readFirst: true },
  { remote: 'дата', readFirst: false },
])(
  'сверяет сортировку «$remote» ревизии 6 с подтверждённой записью, чтение первым $readFirst',
  async ({ remote, readFirst }) => {
    const { store, list, save } = setup([entry('sort', 'номер', 4)]);
    const writing = deferred<Preference>();
    const read = deferred<Preference[]>();
    save.mockReturnValueOnce(writing.promise);
    list.mockReturnValueOnce(read.promise);
    const key = legacy('sort');
    store.set(key, 'дата');
    await vi.advanceTimersByTimeAsync(350);
    expect(save).toHaveBeenCalledExactlyOnceWith('sort', { value: 'дата' }, 4);
    const done = vi.fn();
    const first = store.retry().then(done);
    const second = store.retry().then(done);
    const snapshot = [entry('sort', remote, 6)];
    expect(list).toHaveBeenCalledOnce();
    if (readFirst) {
      read.resolve(snapshot);
      await vi.advanceTimersByTimeAsync(0);
      expect(done).not.toHaveBeenCalled();
      expect(store.hasPending(key)).toBe(true);
      writing.resolve(entry('sort', 'дата', 5));
    } else {
      writing.resolve(entry('sort', 'дата', 5));
      await vi.advanceTimersByTimeAsync(0);
      expect(store.hasPending(key)).toBe(false);
      expect(store.read(key)).toBe('дата');
      expect(done).not.toHaveBeenCalled();
      read.resolve(snapshot);
    }
    await Promise.all([first, second]);
    await vi.runAllTimersAsync();
    expect(done).toHaveBeenCalledTimes(2);
    expect(store.read(key)).toBe(remote);
    expect(store.error).toBe(remote === 'дата' ? '' : 'preferences.remoteConflict');
    expect(store.hasPending(key)).toBe(false);
    expect(list).toHaveBeenCalledOnce();
    expect(save).toHaveBeenCalledExactlyOnceWith('sort', { value: 'дата' }, 4);
    store.set(key, 'номер');
    await vi.advanceTimersByTimeAsync(350);
    expect(save).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenLastCalledWith('sort', { value: 'номер' }, 6);
    store.dispose();
  },
);

it('сохраняет новое изменение после подтверждения записи во время чтения', async () => {
  const initial = [entry('sort', 'номер', 4)];
  const { store, list, save } = setup(initial);
  const writing = deferred<Preference>();
  const read = deferred<Preference[]>();
  save.mockReturnValueOnce(writing.promise);
  list.mockReturnValueOnce(read.promise);
  const key = legacy('sort');
  store.set(key, 'дата');
  await vi.advanceTimersByTimeAsync(350);
  const retry = store.retry();
  store.set(key, 'сумма');
  writing.resolve(entry('sort', 'дата', 5));
  await vi.advanceTimersByTimeAsync(350);
  expect(save).toHaveBeenCalledOnce();
  expect(store.read(key)).toBe('сумма');
  read.resolve(initial);
  await retry;
  expect(save.mock.calls).toEqual([
    ['sort', { value: 'дата' }, 4],
    ['sort', { value: 'сумма' }, 5],
  ]);
  expect(store.read(key)).toBe('сумма');
  expect(store.hasPending(key)).toBe(false);
  expect(store.error).toBe('');
  store.dispose();
});

it.each([false, true])(
  'после 409 принимает серверную ревизию и проверяет совпадение значений, конфликт %s',
  async (conflict) => {
    const initial = [entry('columns', ['старое'], 4)];
    const { store, list, save } = setup(initial);
    const remote = conflict ? ['серверное'] : ['дата'];
    const refresh = deferred<Preference[]>();
    list.mockResolvedValueOnce(initial).mockReturnValueOnce(refresh.promise);
    save.mockRejectedValueOnce({ status: 409 });
    const key = legacy('columns');
    store.set(key, ['дата']);
    const done = vi.fn();
    const first = store.retry().then(done);
    await vi.advanceTimersByTimeAsync(0);
    const second = store.retry().then(done);
    expect(list).toHaveBeenCalledTimes(2);
    expect(done).not.toHaveBeenCalled();
    refresh.resolve([entry('columns', remote, 5)]);
    await Promise.all([first, second]);
    await vi.runAllTimersAsync();
    expect(done).toHaveBeenCalledTimes(2);
    expect(store.read(key)).toEqual(remote);
    expect(store.hasPending(key)).toBe(false);
    expect(store.error).toBe(conflict ? 'preferences.conflict' : '');
    expect(save).toHaveBeenCalledExactlyOnceWith('columns', { value: ['дата'] }, 4);
    store.reset(key);
    await vi.advanceTimersByTimeAsync(350);
    expect(save).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenLastCalledWith('columns', { value: null }, 5);
    expect(store.read(key)).toEqual(['роль']);
    store.dispose();
  },
);

it.each([false, true])(
  'сохраняет конфликт активной записи при успешном чтении, чтение первым %s',
  async (readFirst) => {
    const initial = [entry('sort', 'номер', 4)];
    const { store, list, save } = setup(initial);
    const writing = deferred<Preference>();
    const read = deferred<Preference[]>();
    const remote = [entry('sort', 'номер', 5)];
    list.mockReturnValueOnce(read.promise).mockResolvedValueOnce(remote);
    save.mockReturnValueOnce(writing.promise);
    const key = legacy('sort');
    store.set(key, 'дата');
    await vi.advanceTimersByTimeAsync(350);
    const first = store.retry();
    const second = store.retry();
    if (readFirst) {
      read.resolve(initial);
      await vi.advanceTimersByTimeAsync(0);
    }
    writing.reject(Object.assign(new Error('Конфликт'), { status: 409 }));
    await vi.advanceTimersByTimeAsync(0);
    expect(store.error).toBe('preferences.conflict');
    if (!readFirst) read.resolve(initial);
    await Promise.all([first, second]);
    expect(store.error).toBe('preferences.conflict');
    expect(store.read(key)).toBe('номер');
    expect(store.hasPending(key)).toBe(false);
    expect(save).toHaveBeenCalledOnce();
    expect(list).toHaveBeenCalledTimes(2);
    store.set(key, 'сумма');
    await vi.advanceTimersByTimeAsync(350);
    expect(save).toHaveBeenLastCalledWith('sort', { value: 'сумма' }, 5);
    store.dispose();
  },
);

it('сохраняет конфликт после 409 при последующем сбое исходного чтения повтора', async () => {
  const { store, list, save } = setup([entry('sort', 'номер', 4)]);
  const writing = deferred<Preference>();
  const read = deferred<Preference[]>();
  const refresh = deferred<Preference[]>();
  save.mockReturnValueOnce(writing.promise);
  list.mockReturnValueOnce(read.promise).mockReturnValueOnce(refresh.promise);
  const key = legacy('sort');
  store.set(key, 'дата');
  await vi.advanceTimersByTimeAsync(350);
  expect(save).toHaveBeenCalledExactlyOnceWith('sort', { value: 'дата' }, 4);
  const done = vi.fn();
  const first = store.retry().then(done);
  const second = store.retry().then(done);
  expect(list).toHaveBeenCalledOnce();
  writing.reject(Object.assign(new Error('Конфликт'), { status: 409 }));
  await vi.advanceTimersByTimeAsync(0);
  expect(list).toHaveBeenCalledTimes(2);
  refresh.resolve([entry('sort', 'номер', 5)]);
  await vi.advanceTimersByTimeAsync(0);
  expect(store.error).toBe('preferences.conflict');
  expect(store.read(key)).toBe('номер');
  expect(store.hasPending(key)).toBe(false);
  expect(done).not.toHaveBeenCalled();
  read.reject(new Error('Ошибка исходного чтения'));
  await Promise.all([first, second]);
  await vi.runAllTimersAsync();
  expect(done).toHaveBeenCalledTimes(2);
  expect(store.error).toBe('preferences.conflict');
  expect(store.read(key)).toBe('номер');
  expect(store.hasPending(key)).toBe(false);
  expect(list).toHaveBeenCalledTimes(2);
  expect(save).toHaveBeenCalledOnce();
  store.set(key, 'сумма');
  await vi.advanceTimersByTimeAsync(350);
  expect(save).toHaveBeenLastCalledWith('sort', { value: 'сумма' }, 5);
  store.dispose();
});

it.each([null, undefined])(
  'оба повтора завершаются штатно и сохраняют очередь при отклонении записи со значением %s',
  async (reason) => {
    const { store, list, save } = setup([entry('sort', 'номер', 4)]);
    const key = legacy('sort');
    save.mockRejectedValueOnce(reason);
    store.set(key, 'дата');
    const done = vi.fn();
    const first = store.retry().then(done);
    const second = store.retry().then(done);
    await Promise.all([first, second]);
    expect(done).toHaveBeenCalledTimes(2);
    expect(list).toHaveBeenCalledOnce();
    expect(save).toHaveBeenCalledExactlyOnceWith('sort', { value: 'дата' }, 4);
    expect(store.error).toBe('preferences.saveFailed');
    expect(store.hasPending(key)).toBe(true);
    expect(store.read(key)).toBe('дата');

    await Promise.all([store.retry(), store.retry()]);
    await vi.runAllTimersAsync();
    expect(list).toHaveBeenCalledTimes(2);
    expect(save.mock.calls).toEqual([
      ['sort', { value: 'дата' }, 4],
      ['sort', { value: 'дата' }, 4],
    ]);
    expect(store.error).toBe('');
    expect(store.hasPending(key)).toBe(false);
    expect(store.read(key)).toBe('дата');
    list.mockResolvedValueOnce([entry('sort', 'дата', 5)]);
    await store.retry();
    expect(list).toHaveBeenCalledTimes(3);
    expect(save).toHaveBeenCalledTimes(2);
    store.dispose();
  },
);

it('снимает ошибку записи при подтверждении того же значения после 409', async () => {
  const initial = [entry('sort', 'номер', 4)];
  const { store, list, save } = setup(initial);
  const key = legacy('sort');
  list.mockResolvedValueOnce(initial).mockResolvedValueOnce([entry('sort', 'дата', 5)]);
  save.mockRejectedValueOnce(new Error('Ошибка сети')).mockRejectedValueOnce({ status: 409 });
  store.set(key, 'дата');
  await store.retry();
  expect(store.error).toBe('preferences.saveFailed');
  expect(store.hasPending(key)).toBe(true);
  await vi.advanceTimersByTimeAsync(350);
  expect(store.error).toBe('');
  expect(store.read(key)).toBe('дата');
  expect(store.hasPending(key)).toBe(false);
  expect(list).toHaveBeenCalledTimes(2);
  expect(save).toHaveBeenCalledTimes(2);
  store.set(key, 'сумма');
  await vi.advanceTimersByTimeAsync(350);
  expect(save).toHaveBeenLastCalledWith('sort', { value: 'сумма' }, 5);
  store.dispose();
});

it('возобновляет отложенную запись при одновременном подтверждении и сбое чтения', async () => {
  const { store, list, save } = setup([entry('sort', 'номер', 4)]);
  const writing = deferred<Preference>();
  const next = deferred<Preference>();
  const read = deferred<Preference[]>();
  save.mockReturnValueOnce(writing.promise).mockReturnValueOnce(next.promise);
  list.mockReturnValueOnce(read.promise);
  const key = legacy('sort');
  store.set(key, 'дата');
  await vi.advanceTimersByTimeAsync(350);
  const done = vi.fn();
  const first = store.retry().then(done);
  const second = store.retry().then(done);
  store.set(key, 'сумма');
  await vi.advanceTimersByTimeAsync(350);
  expect(save).toHaveBeenCalledOnce();
  writing.resolve(entry('sort', 'дата', 5));
  read.reject(new Error('Ошибка чтения'));
  await vi.advanceTimersByTimeAsync(0);
  expect(save.mock.calls).toEqual([
    ['sort', { value: 'дата' }, 4],
    ['sort', { value: 'сумма' }, 5],
  ]);
  expect(done).not.toHaveBeenCalled();
  next.resolve(entry('sort', 'сумма', 6));
  await Promise.all([first, second]);
  expect(done).toHaveBeenCalledTimes(2);
  expect(store.read(key)).toBe('сумма');
  expect(store.hasPending(key)).toBe(false);
  await vi.runAllTimersAsync();
  expect(save).toHaveBeenCalledTimes(2);
  store.dispose();
});

it('сохраняет независимый ключ по таймеру во время ожидания активной записи', async () => {
  const { store, list, save } = setup([entry('sort', 'номер', 4)]);
  const writing = deferred<Preference>();
  save.mockReturnValueOnce(writing.promise);
  const sort = legacy('sort');
  const filter = legacy('filter');
  store.set(sort, 'дата');
  await vi.advanceTimersByTimeAsync(350);
  const done = vi.fn();
  const first = store.retry().then(done);
  await vi.advanceTimersByTimeAsync(0);
  store.set(filter, 'активные');
  await vi.advanceTimersByTimeAsync(349);
  expect(save).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1);
  expect(save).toHaveBeenCalledTimes(2);
  expect(save).toHaveBeenLastCalledWith('filter', { value: 'активные' }, 0);
  expect(store.hasPending(filter)).toBe(false);
  expect(store.hasPending(sort)).toBe(true);
  expect(done).not.toHaveBeenCalled();
  const second = store.retry().then(done);
  expect(list).toHaveBeenCalledOnce();
  writing.resolve(entry('sort', 'дата', 5));
  await Promise.all([first, second]);
  expect(done).toHaveBeenCalledTimes(2);
  expect(store.read(sort)).toBe('дата');
  expect(store.read(filter)).toBe('активные');
  expect(save).toHaveBeenCalledTimes(2);
  store.dispose();
});

it.each([false, true])(
  'независимый фильтр сохраняется через 350 мс во время чтения, чтение первым %s',
  async (readFirst) => {
    const initial = [entry('sort', 'номер', 4), entry('filter', 'все', 2)];
    const { store, list, save } = setup(initial);
    const read = deferred<Preference[]>();
    const writing = deferred<Preference>();
    list.mockReturnValueOnce(read.promise);
    save.mockReturnValueOnce(writing.promise);
    const sort = legacy('sort');
    const filter = legacy('filter');
    const done = vi.fn();
    store.set(sort, 'дата');
    const first = store.retry().then(done);
    store.set(filter, 'активные');
    await vi.advanceTimersByTimeAsync(349);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(save).toHaveBeenCalledExactlyOnceWith('filter', { value: 'активные' }, 2);
    expect(store.hasPending(sort)).toBe(true);
    expect(done).not.toHaveBeenCalled();
    const second = store.retry().then(done);
    expect(list).toHaveBeenCalledOnce();
    if (readFirst) {
      read.resolve(initial);
      await vi.advanceTimersByTimeAsync(0);
      expect(save).toHaveBeenCalledTimes(2);
      expect(save).toHaveBeenLastCalledWith('sort', { value: 'дата' }, 4);
      expect(store.hasPending(filter)).toBe(true);
      expect(done).not.toHaveBeenCalled();
      writing.resolve(entry('filter', 'активные', 3));
    } else {
      writing.resolve(entry('filter', 'активные', 3));
      await vi.advanceTimersByTimeAsync(0);
      expect(store.hasPending(filter)).toBe(false);
      expect(save).toHaveBeenCalledOnce();
      expect(done).not.toHaveBeenCalled();
      read.resolve(initial);
    }
    await Promise.all([first, second]);
    await vi.runAllTimersAsync();
    expect(done).toHaveBeenCalledTimes(2);
    expect(save.mock.calls).toEqual([
      ['filter', { value: 'активные' }, 2],
      ['sort', { value: 'дата' }, 4],
    ]);
    expect(store.read(filter)).toBe('активные');
    expect(store.read(sort)).toBe('дата');
    expect(store.hasPending(filter)).toBe(false);
    expect(store.hasPending(sort)).toBe(false);
    expect(store.error).toBe('');
    store.set(filter, 'закрытые');
    await vi.advanceTimersByTimeAsync(350);
    expect(save).toHaveBeenLastCalledWith('filter', { value: 'закрытые' }, 3);
    store.dispose();
  },
);

it('выявляет конфликт несохранённой сортировки по первой записи среди дубликатов', async () => {
  const { store, list, save } = setup([entry('sort', 'номер', 4)]);
  const key = legacy('sort');
  store.set(key, 'сумма');
  list.mockResolvedValueOnce([entry('sort', 'серверное', 5), entry('sort', 'номер', 4)]);
  await Promise.all([store.retry(), store.retry()]);
  await vi.runAllTimersAsync();
  expect(list).toHaveBeenCalledOnce();
  expect(save).not.toHaveBeenCalled();
  expect(store.error).toBe('preferences.remoteConflict');
  expect(store.hasPending(key)).toBe(false);
  expect(store.read(key)).toBe('номер');
  store.dispose();
});

it('не сообщает о конфликте при совпадении с первой записью новой ревизии', async () => {
  const { store, list, save } = setup([entry('sort', 'номер', 4)]);
  const key = legacy('sort');
  store.set(key, 'сумма');
  list.mockResolvedValueOnce([entry('sort', 'сумма', 5), entry('sort', 'дата', 6)]);
  await Promise.all([store.retry(), store.retry()]);
  await vi.runAllTimersAsync();
  expect(list).toHaveBeenCalledOnce();
  expect(save).not.toHaveBeenCalled();
  expect(store.error).toBe('');
  expect(store.hasPending(key)).toBe(false);
  expect(store.read(key)).toBe('дата');
  store.set(key, 'номер');
  await vi.advanceTimersByTimeAsync(350);
  expect(save).toHaveBeenCalledExactlyOnceWith('sort', { value: 'номер' }, 6);
  store.dispose();
});

it('применяет последнюю запись повторяющегося ключа в памяти и кэше', async () => {
  const cache = memoryStorage();
  const { store, list, save } = setup([], cache);
  const key = legacy('sort');
  list.mockResolvedValueOnce([entry('sort', 'номер', 4), entry('sort', 'дата', 5)]);
  await store.retry();
  expect(store.read(key)).toBe('дата');
  expect(save).not.toHaveBeenCalled();
  const reloaded = setup([], cache).store;
  expect(reloaded.read(key)).toBe('дата');
  reloaded.dispose();
  store.set(key, 'сумма');
  await vi.advanceTimersByTimeAsync(350);
  expect(save).toHaveBeenCalledExactlyOnceWith('sort', { value: 'сумма' }, 5);
  store.dispose();
});

it.each([false, true])(
  'применяет последнюю запись активного ключа в памяти и кэше, чтение первым %s',
  async (readFirst) => {
    const cache = memoryStorage();
    const { store, list, save } = setup([entry('sort', 'номер', 4)], cache);
    const writing = deferred<Preference>();
    const read = deferred<Preference[]>();
    const remote = [entry('sort', 'дата', 5), entry('sort', 'сумма', 6)];
    save.mockReturnValueOnce(writing.promise);
    list.mockReturnValueOnce(read.promise);
    const key = legacy('sort');
    store.set(key, 'дата');
    await vi.advanceTimersByTimeAsync(350);
    expect(save).toHaveBeenCalledExactlyOnceWith('sort', { value: 'дата' }, 4);
    const done = vi.fn();
    const first = store.retry().then(done);
    const second = store.retry().then(done);
    if (readFirst) {
      read.resolve(remote);
      await vi.advanceTimersByTimeAsync(0);
      expect(done).not.toHaveBeenCalled();
      writing.resolve(entry('sort', 'дата', 5));
    } else {
      writing.resolve(entry('sort', 'дата', 5));
      await vi.advanceTimersByTimeAsync(0);
      expect(store.read(key)).toBe('дата');
      expect(store.hasPending(key)).toBe(false);
      expect(done).not.toHaveBeenCalled();
      read.resolve(remote);
    }
    await Promise.all([first, second]);
    expect(done).toHaveBeenCalledTimes(2);
    expect(list).toHaveBeenCalledOnce();
    expect(save).toHaveBeenCalledOnce();
    expect(store.error).toBe('');
    expect(store.hasPending(key)).toBe(false);
    expect(store.read(key)).toBe('сумма');
    const reloaded = setup([], cache).store;
    expect(reloaded.read(key)).toBe('сумма');
    reloaded.dispose();
    store.set(key, 'номер');
    await vi.advanceTimersByTimeAsync(350);
    expect(save).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenLastCalledWith('sort', { value: 'номер' }, 6);
    store.dispose();
  },
);

it('сверяет новое изменение активного ключа по первому дубликату', async () => {
  const { store, list, save } = setup([entry('sort', 'номер', 4)]);
  const writing = deferred<Preference>();
  const read = deferred<Preference[]>();
  save.mockReturnValueOnce(writing.promise);
  list.mockReturnValueOnce(read.promise);
  const key = legacy('sort');
  store.set(key, 'дата');
  await vi.advanceTimersByTimeAsync(350);
  const retry = store.retry();
  store.set(key, 'сумма');
  writing.resolve(entry('sort', 'дата', 5));
  await vi.advanceTimersByTimeAsync(0);
  expect(store.hasPending(key)).toBe(true);
  read.resolve([entry('sort', 'сумма', 6), entry('sort', 'номер', 7)]);
  await retry;
  await vi.runAllTimersAsync();
  expect(store.error).toBe('');
  expect(store.hasPending(key)).toBe(false);
  expect(store.read(key)).toBe('номер');
  expect(save).toHaveBeenCalledExactlyOnceWith('sort', { value: 'дата' }, 4);
  store.set(key, 'дата');
  await vi.advanceTimersByTimeAsync(350);
  expect(save).toHaveBeenLastCalledWith('sort', { value: 'дата' }, 7);
  store.dispose();
});

it('сохраняет ошибку активной записи после чтения до следующего повтора', async () => {
  const initial = [entry('sort', 'номер', 4)];
  const { store, list, save } = setup(initial);
  const writing = deferred<Preference>();
  const read = deferred<Preference[]>();
  save.mockReturnValueOnce(writing.promise);
  list.mockReturnValueOnce(read.promise);
  const key = legacy('sort');
  store.set(key, 'дата');
  await vi.advanceTimersByTimeAsync(350);
  expect(save).toHaveBeenCalledExactlyOnceWith('sort', { value: 'дата' }, 4);
  const done = vi.fn();
  const first = store.retry().then(done);
  read.resolve(initial);
  await vi.advanceTimersByTimeAsync(0);
  const second = store.retry().then(done);
  expect(list).toHaveBeenCalledOnce();
  expect(done).not.toHaveBeenCalled();
  expect(save).toHaveBeenCalledOnce();
  writing.reject(new Error('Ошибка сети'));
  await Promise.all([first, second]);
  await vi.runAllTimersAsync();
  expect(done).toHaveBeenCalledTimes(2);
  expect(list).toHaveBeenCalledOnce();
  expect(save).toHaveBeenCalledOnce();
  expect(store.hasPending(key)).toBe(true);
  expect(store.read(key)).toBe('дата');
  expect(store.error).toBe('preferences.saveFailed');

  await Promise.all([store.retry(), store.retry()]);
  expect(list).toHaveBeenCalledTimes(2);
  expect(save.mock.calls).toEqual([
    ['sort', { value: 'дата' }, 4],
    ['sort', { value: 'дата' }, 4],
  ]);
  expect(store.hasPending(key)).toBe(false);
  expect(store.read(key)).toBe('дата');
  expect(store.error).toBe('');
  list.mockResolvedValueOnce([entry('sort', 'дата', 5)]);
  await store.retry();
  await vi.runAllTimersAsync();
  expect(list).toHaveBeenCalledTimes(3);
  expect(save).toHaveBeenCalledTimes(2);
  store.dispose();
});

it('считает отсутствующий ключ ревизией ноль при ошибке активной записи', async () => {
  const { store, list, save } = setup([entry('sort', 'номер', 4)]);
  const writing = deferred<Preference>();
  const read = deferred<Preference[]>();
  save.mockReturnValueOnce(writing.promise);
  list.mockReturnValueOnce(read.promise);
  const key = legacy('sort');
  store.set(key, 'дата');
  await vi.advanceTimersByTimeAsync(350);
  expect(save).toHaveBeenCalledExactlyOnceWith('sort', { value: 'дата' }, 4);
  const done = vi.fn();
  const first = store.retry().then(done);
  read.resolve([]);
  await vi.advanceTimersByTimeAsync(0);
  const second = store.retry().then(done);
  expect(list).toHaveBeenCalledOnce();
  expect(done).not.toHaveBeenCalled();
  writing.reject(new Error('Ошибка записи'));
  await Promise.all([first, second]);
  await vi.runAllTimersAsync();
  expect(done).toHaveBeenCalledTimes(2);
  expect(list).toHaveBeenCalledOnce();
  expect(save).toHaveBeenCalledOnce();
  expect(store.hasPending(key)).toBe(false);
  expect(store.error).toBe('preferences.remoteConflict');
  expect(store.read(key)).toBe('номер');

  await store.retry();
  expect(list).toHaveBeenCalledTimes(2);
  expect(save).toHaveBeenCalledOnce();
  expect(store.hasPending(key)).toBe(false);
  expect(store.error).toBe('');
  store.dispose();
});

it('сохраняет новое значение после сбоя чтения, если запись отклонена до таймера', async () => {
  const { store, list, save } = setup([entry('sort', 'номер', 4)]);
  const writing = deferred<Preference>();
  const next = deferred<Preference>();
  const read = deferred<Preference[]>();
  save.mockReturnValueOnce(writing.promise).mockReturnValueOnce(next.promise);
  list.mockReturnValueOnce(read.promise);
  const key = legacy('sort');
  store.set(key, 'дата');
  await vi.advanceTimersByTimeAsync(350);
  expect(save).toHaveBeenCalledExactlyOnceWith('sort', { value: 'дата' }, 4);
  const done = vi.fn();
  const first = store.retry().then(done);
  const second = store.retry().then(done);
  store.set(key, 'сумма');
  await vi.advanceTimersByTimeAsync(349);
  writing.reject(new Error('Ошибка первой записи'));
  await vi.advanceTimersByTimeAsync(0);
  expect(store.error).toBe('preferences.saveFailed');
  expect(store.hasPending(key)).toBe(true);
  expect(store.read(key)).toBe('сумма');
  expect(save).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1);
  expect(list).toHaveBeenCalledOnce();
  expect(done).not.toHaveBeenCalled();
  read.reject(new Error('Ошибка чтения'));
  await vi.advanceTimersByTimeAsync(0);
  expect(save.mock.calls).toEqual([
    ['sort', { value: 'дата' }, 4],
    ['sort', { value: 'сумма' }, 4],
  ]);
  expect(done).not.toHaveBeenCalled();
  next.resolve(entry('sort', 'сумма', 5));
  await Promise.all([first, second]);
  await vi.runAllTimersAsync();
  expect(done).toHaveBeenCalledTimes(2);
  expect(list).toHaveBeenCalledOnce();
  expect(save).toHaveBeenCalledTimes(2);
  expect(store.hasPending(key)).toBe(false);
  expect(store.read(key)).toBe('сумма');
  store.dispose();
});

it('при сбое чтения и занятой записи оставляет новое изменение до повтора', async () => {
  const initial = [entry('sort', 'номер', 4)];
  const { store, list, save } = setup(initial);
  const writing = deferred<Preference>();
  const read = deferred<Preference[]>();
  save.mockReturnValueOnce(writing.promise);
  list.mockReturnValueOnce(read.promise);
  const key = legacy('sort');
  store.set(key, 'дата');
  await vi.advanceTimersByTimeAsync(350);
  expect(save).toHaveBeenCalledExactlyOnceWith('sort', { value: 'дата' }, 4);
  const done = vi.fn();
  const first = store.retry().then(done);
  const second = store.retry().then(done);
  store.set(key, 'сумма');
  await vi.advanceTimersByTimeAsync(350);
  expect(save).toHaveBeenCalledOnce();
  expect(list).toHaveBeenCalledOnce();
  expect(store.read(key)).toBe('сумма');
  read.reject(new Error('Ошибка чтения'));
  await vi.advanceTimersByTimeAsync(0);
  expect(done).not.toHaveBeenCalled();
  expect(save).toHaveBeenCalledOnce();
  writing.reject(new Error('Ошибка записи'));
  await Promise.all([first, second]);
  await vi.runAllTimersAsync();
  expect(done).toHaveBeenCalledTimes(2);
  expect(list).toHaveBeenCalledOnce();
  expect(save).toHaveBeenCalledOnce();
  expect(store.hasPending(key)).toBe(true);
  expect(store.read(key)).toBe('сумма');
  expect(store.error).toBe('preferences.saveFailed');

  await Promise.all([store.retry(), store.retry()]);
  expect(list).toHaveBeenCalledTimes(2);
  expect(save.mock.calls).toEqual([
    ['sort', { value: 'дата' }, 4],
    ['sort', { value: 'сумма' }, 4],
  ]);
  expect(store.hasPending(key)).toBe(false);
  expect(store.read(key)).toBe('сумма');
  expect(store.error).toBe('');
  list.mockResolvedValueOnce([entry('sort', 'сумма', 5)]);
  await store.retry();
  await vi.runAllTimersAsync();
  expect(list).toHaveBeenCalledTimes(3);
  expect(save).toHaveBeenCalledTimes(2);
  store.dispose();
});

it.each([
  [true, true],
  [true, false],
  [false, true],
  [false, false],
])(
  'после 409 сверяет сброс с самой свежей ревизией, чтение первым %s, совпадение %s',
  async (readFirst, matches) => {
    const { store, list, save } = setup([entry('columns', ['дата'], 4)]);
    const key = legacy('columns');
    const writing = deferred<Preference>();
    const read = deferred<Preference[]>();
    const other = ['номер'];
    const latest = matches ? null : other;
    list
      .mockReturnValueOnce(read.promise)
      .mockResolvedValueOnce([entry('columns', matches ? other : null, 5)]);
    save.mockReturnValueOnce(writing.promise);
    store.reset(key);
    await vi.advanceTimersByTimeAsync(350);
    const first = store.retry();
    const second = store.retry();
    const result = [entry('columns', latest, 6)];
    if (readFirst) {
      read.resolve(result);
      await vi.advanceTimersByTimeAsync(0);
    }
    writing.reject(Object.assign(new Error('Конфликт'), { status: 409 }));
    await vi.advanceTimersByTimeAsync(0);
    if (!readFirst) read.resolve(result);
    await Promise.all([first, second]);
    expect(store.readPersonal(key)).toEqual(latest);
    expect(store.hasPending(key)).toBe(false);
    expect(store.error).toBe(matches ? '' : 'preferences.remoteConflict');
    expect(save).toHaveBeenCalledOnce();
    store.set(key, ['сумма']);
    await vi.advanceTimersByTimeAsync(350);
    expect(save).toHaveBeenLastCalledWith('columns', { value: ['сумма'] }, 6);
    store.dispose();
  },
);
