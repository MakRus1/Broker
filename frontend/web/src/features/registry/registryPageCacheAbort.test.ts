import { expect, it, vi } from 'vitest';
import { RegistryPageCache, RegistryPageChanged } from './registryPageCache';

function page(index: number) {
  return { items: [{ id: String(index) }], next_cursor: index + 1 };
}

function setup() {
  const cache = new RegistryPageCache<{ id: string }, number>(1);
  for (let index = 0; index < 3; index++) {
    cache.append(page(index));
    cache.evict();
  }
  const controller = new AbortController();
  const { signal } = controller;
  const add = vi.spyOn(signal, 'addEventListener');
  const remove = vi.spyOn(signal, 'removeEventListener');
  function expectListeners(added: number, removed = added) {
    expect(add).toHaveBeenCalledTimes(added);
    expect(remove).toHaveBeenCalledTimes(removed);
    for (const [type, listener] of add.mock.calls.slice(0, removed)) {
      expect(type).toBe('abort');
      expect(remove).toHaveBeenCalledWith('abort', listener);
    }
  }
  return { cache, controller, signal, expectListeners };
}

function deferredPage() {
  let resolve!: (value: ReturnType<typeof page>) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<ReturnType<typeof page>>((accept, fail) => {
    resolve = accept;
    reject = fail;
  });
  return { promise, resolve, reject };
}

it.each(['resolve', 'reject'])('aborts before a late %s', async (outcome) => {
  const { cache, controller, signal, expectListeners } = setup();
  const pending = deferredPage();
  const fetch = vi.fn(() => pending.promise);
  const validate = vi.spyOn(cache, 'validate');
  const reading = cache.readRows(new Set(['1', '0']), fetch, signal);
  expect(fetch.mock.calls).toEqual([[undefined]]);
  controller.abort();

  const tick = new Promise<void>((resolve) => setTimeout(resolve, 0));
  await expect(Promise.race([reading, tick])).rejects.toThrow('Selection request aborted');
  expectListeners(1);
  if (outcome === 'resolve') pending.resolve(page(0));
  else pending.reject(new Error('Late failure'));
  await tick;

  expect(fetch.mock.calls).toEqual([[undefined]]);
  expect(validate).not.toHaveBeenCalled();
  expect(cache.items).toEqual(page(2).items);
  expect(cache.get(0)).toBeUndefined();
  expect(cache.get(1)).toBeUndefined();
  expectListeners(1);
});

it('handles cancellation inside a loader that keeps waiting', async () => {
  const { cache, controller, signal, expectListeners } = setup();
  const pending = deferredPage();
  const reading = cache.readRows(
    new Set(['0']),
    () => {
      controller.abort();
      return pending.promise;
    },
    signal,
  );
  const tick = new Promise<void>((resolve) => setTimeout(resolve, 0));
  await expect(Promise.race([reading, tick])).rejects.toThrow('Selection request aborted');
  expectListeners(1);
  pending.resolve(page(0));
  await tick;
});

it('cleans up each successful load and preserves registry order', async () => {
  const { cache, signal, expectListeners } = setup();
  const first = deferredPage();
  const fetch = vi.fn((cursor: number | undefined) => {
    if (cursor === undefined) return first.promise;
    expectListeners(2, 1);
    return Promise.resolve(page(cursor));
  });
  const reading = cache.readRows(new Set(['2', '1', '0']), fetch, signal);
  expectListeners(1, 0);
  first.resolve(page(0));
  await expect(reading).resolves.toEqual([{ id: '0' }, { id: '1' }, { id: '2' }]);
  expect(fetch.mock.calls).toEqual([[undefined], [1]]);
  expectListeners(2);
  expect(cache.items).toEqual(page(2).items);
});

it('cleans up before reporting a changed page', async () => {
  const { cache, signal, expectListeners } = setup();
  const pending = deferredPage();
  const reading = cache.readRows(new Set(['0']), () => pending.promise, signal);
  pending.resolve({ ...page(0), next_cursor: 9 });
  await expect(reading).rejects.toThrow(RegistryPageChanged);
  expectListeners(1);
});

it('preserves loader errors and removes listeners on rejection and throw', async () => {
  const { cache, signal, expectListeners } = setup();
  const pending = deferredPage();
  const failure = new Error('Page unavailable');
  const ids = new Set(['0']);
  const reading = cache.readRows(ids, () => pending.promise, signal);
  pending.reject(failure);
  await expect(reading).rejects.toBe(failure);
  expectListeners(1);
  const fetch = () => {
    throw failure;
  };
  await expect(cache.readRows(ids, fetch, signal)).rejects.toBe(failure);
  expectListeners(2);
});
