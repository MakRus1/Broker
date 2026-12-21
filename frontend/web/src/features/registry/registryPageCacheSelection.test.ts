import { expect, it, vi } from 'vitest';
import { RegistryPageCache, RegistryPageChanged } from './registryPageCache';

function page(index: number) {
  return {
    items: ['a', 'b'].map((suffix) => ({ id: `${index}-${suffix}`, value: index })),
    next_cursor: index + 1,
  };
}

type Row = ReturnType<typeof page>['items'][number];

function history(length: number) {
  const cache = new RegistryPageCache<Row, number>(1);
  for (let index = 0; index < length; index++) {
    cache.append(page(index));
    cache.evict();
  }
  return cache;
}

function countReads<T>(entries: T[]) {
  let reads = 0;
  entries.forEach((entry, index) => {
    Object.defineProperty(entries, index, {
      get() {
        reads++;
        return entry;
      },
    });
  });
  return () => reads;
}

async function selectionWork(length: number) {
  const cache = history(length);
  cache.protect([20]);
  cache.restore(10, page(10));
  cache.evict();
  expect(cache.items).toEqual(page(10).items);
  const pageReads = countReads(cache.pages);
  const rowReads = countReads(cache.rows);
  const fetch = vi.fn(async (cursor: number | undefined) => page(cursor ?? 0));
  const signal = new AbortController().signal;

  expect(await cache.readRows(new Set(), fetch, signal)).toEqual([]);
  expect([pageReads(), rowReads()]).toEqual([0, 0]);
  expect(fetch).not.toHaveBeenCalled();

  const ids = new Set(['10-b', '2-b', '0-a', '2-a']);
  const membership = vi.spyOn(ids, 'has');
  const result = await cache.readRows(ids, fetch, signal);
  const work = [pageReads(), rowReads(), membership.mock.calls.length];
  expect(result).toEqual([page(0).items[0], ...page(2).items, page(10).items[1]]);
  expect(fetch.mock.calls).toEqual([[undefined], [2]]);
  expect(cache.items).toEqual(page(10).items);
  expect(cache.get(0)).toBeUndefined();
  expect(cache.get(4)).toBeUndefined();
  return work;
}

it('bounds selection work by the chosen pages independently of history length', async () => {
  const short = await selectionWork(16);
  const long = await selectionWork(1024);
  expect(long).toEqual(short);
  for (const reads of long) expect(reads).toBeLessThanOrEqual(6);
});

it('keeps the index intact after rejected appends, restores and repeated eviction', async () => {
  const cache = history(2);
  const fresh = page(2).items[0];
  const duplicate = page(0).items[1];
  expect(() => cache.append({ items: [fresh, duplicate], next_cursor: 3 })).toThrow(
    RegistryPageChanged,
  );
  expect(() => cache.append({ items: [fresh, fresh], next_cursor: 3 })).toThrow(
    RegistryPageChanged,
  );
  expect(() => cache.append({ items: [fresh], next_cursor: 2 })).toThrow(RegistryPageChanged);
  expect(cache.pages).toHaveLength(2);
  expect(cache.rows).toHaveLength(4);
  const fetch = vi.fn(async (cursor: number | undefined) => page(cursor ?? 0));
  const signal = new AbortController().signal;
  await expect(cache.readRows(new Set([fresh.id]), fetch, signal)).rejects.toThrow(
    RegistryPageChanged,
  );
  expect(fetch).not.toHaveBeenCalled();

  cache.append(page(2));
  cache.evict();
  cache.protect([0]);
  cache.restore(0, page(0));
  cache.evict();
  const ids = new Set([fresh.id, duplicate.id]);
  expect(await cache.readRows(ids, fetch, signal)).toEqual([duplicate, fresh]);
  expect(fetch.mock.calls).toEqual([[2]]);
  expect(cache.items).toEqual(page(0).items);

  cache.protect([4]);
  cache.restore(2, page(2));
  cache.evict();
  expect(await cache.readRows(ids, fetch, signal)).toEqual([duplicate, fresh]);
  expect(fetch.mock.calls).toEqual([[2], [undefined]]);
  expect(cache.items).toEqual(page(2).items);
});

it('validates the entire selected page including unselected identities and cursor', async () => {
  const cache = history(3);
  const ids = new Set(['0-a']);
  const signal = new AbortController().signal;
  const original = page(0);
  for (const changed of [
    { ...original, items: original.items.slice(0, 1) },
    { ...original, items: [original.items[0], page(1).items[1]] },
    { ...original, items: [...original.items].reverse() },
    { ...original, next_cursor: 99 },
  ]) {
    await expect(cache.readRows(ids, async () => changed, signal)).rejects.toThrow(
      RegistryPageChanged,
    );
  }
  expect(cache.items).toEqual(page(2).items);
  expect(await cache.readRows(ids, async () => original, signal)).toEqual([original.items[0]]);
});

it('prioritizes cancellation when the selection contains known and missing ids', async () => {
  const cache = history(1);
  const fetch = vi.fn(async (cursor: number | undefined) => page(cursor ?? 0));
  const controller = new AbortController();
  controller.abort();
  const active = new AbortController().signal;
  for (const ids of [new Set(['0-a', 'missing']), new Set(['missing', '0-a'])]) {
    await expect(cache.readRows(ids, fetch, controller.signal)).rejects.toThrow(
      'Selection request aborted',
    );
    await expect(cache.readRows(ids, fetch, active)).rejects.toThrow(RegistryPageChanged);
  }
  expect(fetch).not.toHaveBeenCalled();
});

it('stops before fetching or immediately after an aborted fetch', async () => {
  const cache = history(3);
  const ids = new Set(['1-a', '0-b']);
  const before = new AbortController();
  before.abort();
  const during = new AbortController();
  const fetch = vi.fn(async (cursor: number | undefined) => {
    during.abort();
    return page(cursor ?? 0);
  });
  await expect(cache.readRows(ids, fetch, before.signal)).rejects.toThrow('aborted');
  expect(fetch).not.toHaveBeenCalled();
  await expect(cache.readRows(ids, fetch, during.signal)).rejects.toThrow('aborted');
  expect(fetch.mock.calls).toEqual([[undefined]]);
  expect(cache.items).toEqual(page(2).items);
});
