import type { Preference } from '../../shared/api/bff';
import { afterEach, expect, it, vi } from 'vitest';
import { PreferenceStore, type PreferenceTransport } from './preferenceStore';

const key = 'broker:registry:author:sort';
const initial: Preference = { key: 'sort', value: { value: 'номер' }, revision: 4 };

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((accept, fail) => {
    resolve = accept;
    reject = fail;
  });
  return { promise, resolve, reject };
}

function setup() {
  vi.useFakeTimers();
  const list = vi.fn<PreferenceTransport['list']>(async () => [initial]);
  const save = vi.fn<PreferenceTransport['save']>(async (key, value, revision) => ({
    key,
    value,
    revision: revision + 1,
  }));
  const store = new PreferenceStore('actor', 'author', 'org', { list, save }, [initial]);
  store.set(key, 'дата');
  const listener = vi.fn();
  store.subscribe(listener);
  return { store, list, save, listener };
}

afterEach(() => vi.useRealTimers());

it('после закрытия повтор завершается без чтения, записи и уведомлений', async () => {
  const { store, list, save, listener } = setup();
  const version = store.snapshot();
  store.dispose();
  await Promise.all([store.retry(), store.retry()]);
  await vi.runAllTimersAsync();
  expect(list).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
  expect(listener).not.toHaveBeenCalled();
  expect(store.snapshot()).toBe(version);
});

it.each(['успех', 'ошибка'])('закрытие во время чтения, результат — %s', async (result) => {
  const { store, list, save, listener } = setup();
  const read = deferred<Preference[]>();
  list.mockReturnValueOnce(read.promise);
  const first = store.retry();
  await vi.advanceTimersByTimeAsync(350);
  expect(list).toHaveBeenCalledOnce();
  expect(save).not.toHaveBeenCalled();
  const version = store.snapshot();
  store.dispose();

  // Новый повтор не должен ждать ответа на запрос закрытого экземпляра.
  const done = vi.fn();
  const closed = store.retry().then(done);
  await vi.advanceTimersByTimeAsync(0);
  expect(done).toHaveBeenCalledOnce();
  expect(list).toHaveBeenCalledOnce();

  if (result === 'успех') {
    read.resolve([{ key: 'sort', value: { value: 'сумма' }, revision: 5 }]);
  } else {
    read.reject(new Error('Ошибка чтения'));
  }
  await Promise.all([first, closed]);
  await store.retry();
  await vi.runAllTimersAsync();
  expect(list).toHaveBeenCalledOnce();
  expect(save).not.toHaveBeenCalled();
  expect(listener).not.toHaveBeenCalled();
  expect(store.snapshot()).toBe(version);
  expect(store.read(key)).toBe('дата');
  expect(store.error).toBe('');
});

it('открытый экземпляр объединяет повторы и сохраняет отложенное изменение', async () => {
  const { store, list, save, listener } = setup();
  const read = deferred<Preference[]>();
  const writing = deferred<Preference>();
  list.mockReturnValueOnce(read.promise);
  save.mockReturnValueOnce(writing.promise);
  const first = store.retry();
  const second = store.retry();
  expect(second).toBe(first);
  await vi.advanceTimersByTimeAsync(350);
  expect(list).toHaveBeenCalledOnce();
  expect(save).not.toHaveBeenCalled();
  read.resolve([initial]);
  await vi.advanceTimersByTimeAsync(0);
  expect(save).toHaveBeenCalledExactlyOnceWith('sort', { value: 'дата' }, 4);
  expect(store.hasPending(key)).toBe(true);
  writing.resolve({ key: 'sort', value: { value: 'дата' }, revision: 5 });
  await Promise.all([first, second]);
  expect(store.hasPending(key)).toBe(false);
  expect(store.read(key)).toBe('дата');
  expect(listener).toHaveBeenCalled();
  expect(store.error).toBe('');
  store.dispose();
});
