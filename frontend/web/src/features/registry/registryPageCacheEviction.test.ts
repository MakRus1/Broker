import { expect, it, vi } from 'vitest';
import { RegistryPageCache } from './registryPageCache';

function page(index: number) {
  return { items: [{ id: String(index), name: `Row ${index}` }], next_cursor: index + 1 };
}

type Row = ReturnType<typeof page>['items'][number];

function evictionPageReads(historyLength: number) {
  const cache = new RegistryPageCache<Row, number>(3);
  for (let index = 0; index < 3; index++) cache.append(page(index));
  cache.protect([1]);
  for (let index = 3; index < historyLength; index++) {
    cache.append(page(index));
    cache.evict();
  }

  let reads = 0;
  cache.pages.forEach((stored, index) => {
    Object.defineProperty(cache.pages, index, {
      get() {
        reads++;
        return stored;
      },
    });
  });
  const measure = () => {
    reads = 0;
    cache.evict();
    return reads;
  };

  const atLimit = measure();
  cache.restore(3, page(3));
  const aboveLimit = measure();
  expect(cache.get(3)).toBeUndefined();

  cache.protect([1, 3]);
  cache.restore(3, page(3));
  const allProtected = measure();
  expect(cache.items).toEqual([0, 1, 2, 3].flatMap((index) => page(index).items));

  return [atLimit, aboveLimit, allProtected];
}

it('bounds eviction work by loaded pages regardless of history length', () => {
  const shortHistory = evictionPageReads(8);
  const longHistory = evictionPageReads(1_024);
  expect(longHistory).toEqual(shortHistory);
  for (const reads of longHistory) expect(reads).toBeLessThanOrEqual(4);
});

it('evicts the farthest pages first and breaks ties by page index after restores', () => {
  const cache = new RegistryPageCache<Row, number>(3);
  for (let index = 0; index < 9; index++) cache.append(page(index));
  cache.evict();
  for (let index = 5; index >= 0; index--) cache.restore(index, page(index));
  cache.protect([5]);

  const evicted: number[] = [];
  cache.pages.forEach((stored, index) => {
    let items = stored.items;
    Object.defineProperty(stored, 'items', {
      get: () => items,
      set(value: Row[] | undefined) {
        if (value === undefined) evicted.push(index);
        items = value;
      },
    });
  });
  cache.evict();

  expect(evicted).toEqual([0, 8, 1, 7, 2, 3]);
  expect(cache.items).toEqual([4, 5, 6].flatMap((index) => page(index).items));
});

it('keeps protected neighbors above the limit and preserves selection after re-eviction', async () => {
  const cache = new RegistryPageCache<Row, number>(2);
  for (let index = 0; index < 6; index++) cache.append(page(index));
  const rows = cache.rows;
  cache.protect([2]);
  cache.evict();
  expect(cache.items).toEqual([1, 2, 3].flatMap((index) => page(index).items));

  cache.protect([4]);
  cache.restore(4, page(4));
  cache.restore(5, page(5));
  cache.evict();
  expect(cache.get(4)).toEqual(page(4).items[0]);

  cache.protect([2]);
  cache.restore(2, page(2));
  cache.restore(1, page(1));
  cache.evict();
  expect(cache.get(4)).toBeUndefined();
  expect(cache.rows).toBe(rows);
  expect(cache.pages[4].cursor).toBe(4);
  expect(cache.next).toBe(6);

  const fetch = vi.fn(async (cursor: number | undefined) => page(cursor ?? 0));
  const selected = await cache.readRows(
    new Set(['4', '2', '0']),
    fetch,
    new AbortController().signal,
  );
  expect(selected).toEqual([0, 2, 4].flatMap((index) => page(index).items));
  expect(fetch.mock.calls).toEqual([[undefined], [4]]);
  expect(cache.items).toEqual([1, 2, 3].flatMap((index) => page(index).items));
});
