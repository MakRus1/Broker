import { expect, it, vi } from 'vitest';
import { RegistryPageCache, RegistryPageChanged } from './registryPageCache';

function page(index: number) {
  return {
    items: ['a', 'b'].map((suffix) => ({ id: `${index}-${suffix}` })),
    next_cursor: index + 1,
  };
}

function setup() {
  const cache = new RegistryPageCache<{ id: string }, number>(1);
  for (let index = 0; index < 3; index++) {
    cache.append(page(index));
    cache.evict();
  }
  expect(cache.get(0)).toBeUndefined();
  expect(cache.get(2)).toBeUndefined();
  expect(cache.items).toEqual(page(2).items);
  const fetch = vi.fn(async (cursor: number | undefined) => page(cursor ?? 0));
  return { cache, fetch };
}

it.each([
  ['0-a', 'missing'],
  ['missing', '0-a'],
])('rejects stale selection %s, %s before loading evicted pages', async (first, second) => {
  const { cache, fetch } = setup();
  const ids = new Set([first, second]);
  const controller = new AbortController();
  await expect(cache.readRows(ids, fetch, controller.signal)).rejects.toThrow(RegistryPageChanged);
  expect(fetch).not.toHaveBeenCalled();

  controller.abort();
  await expect(cache.readRows(ids, fetch, controller.signal)).rejects.toThrow(
    'Selection request aborted',
  );
  expect(fetch).not.toHaveBeenCalled();
  expect(cache.items).toEqual(page(2).items);
});

it('rejects unknown-only selections as changed even after cancellation', async () => {
  const { cache, fetch } = setup();
  const controller = new AbortController();
  controller.abort();
  const { signal } = controller;
  for (const ids of [new Set(['missing']), new Set(['missing', 'unknown'])]) {
    await expect(cache.readRows(ids, fetch, signal)).rejects.toThrow(RegistryPageChanged);
    expect(fetch).not.toHaveBeenCalled();
  }
  await expect(cache.readRows(new Set(['missing', '0-a']), fetch, signal)).rejects.toThrow(
    'Selection request aborted',
  );
  expect(fetch).not.toHaveBeenCalled();
  expect(cache.items).toEqual(page(2).items);
});

it('loads each evicted page once and returns selected rows in registry order', async () => {
  const { cache, fetch } = setup();
  const ids = new Set(['2-b', '1-b', '0-b', '1-a', '0-a']);
  const rows = await cache.readRows(ids, fetch, new AbortController().signal);
  expect(rows.map((row) => row.id)).toEqual(['0-a', '0-b', '1-a', '1-b', '2-b']);
  expect(fetch.mock.calls).toEqual([[undefined], [1]]);
  expect(cache.items).toEqual(page(2).items);
  expect(cache.get(0)).toBeUndefined();
  expect(cache.get(2)).toBeUndefined();
});

it('rejects a changed cursor even when all selected identities match', async () => {
  const { cache, fetch } = setup();
  fetch.mockResolvedValueOnce({ ...page(0), next_cursor: 99 });
  const ids = new Set(['0-a', '1-b']);
  const signal = new AbortController().signal;
  await expect(cache.readRows(ids, fetch, signal)).rejects.toThrow(RegistryPageChanged);
  expect(fetch.mock.calls).toEqual([[undefined]]);
  expect(cache.items).toEqual(page(2).items);
});
