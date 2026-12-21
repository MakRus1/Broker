import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useRouteCollapse } from './routeCollapse';

let state: Set<string> | undefined;

vi.mock('react', () => ({
  useState(initializer: () => Set<string>) {
    state ??= initializer();
    return [
      state,
      (next: Set<string>) => {
        state = next;
      },
    ];
  },
}));

beforeEach(() => {
  state = undefined;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it.each([128, 256])('bounds route ID reads for %i current and stale IDs each', (size) => {
  let reads = 0;
  const ids = new Proxy(
    Array.from({ length: size }, (_, index) => `leg-${index}`),
    {
      get(target, property, receiver) {
        if (typeof property === 'string' && /^\d+$/.test(property)) reads += 1;
        return Reflect.get(target, property, receiver);
      },
    },
  );
  const lastId = `leg-${size - 1}`;
  const saved = Array.from({ length: size }, (_, index) => `stale-${index}`);
  saved.push(lastId);
  vi.stubGlobal('sessionStorage', { getItem: () => JSON.stringify(saved) });

  const { collapsed } = useRouteCollapse(ids);

  expect(collapsed.size).toBe(size - 1);
  expect(collapsed.has(lastId)).toBe(false);
  expect(reads).toBeLessThanOrEqual(3 * size);
});

it('restores the same sections after reordering and ignores invalid saved entries', () => {
  const key = 'broker:route-expanded:v2:1:a:b';
  const getItem = vi.fn((requestedKey: string) =>
    requestedKey === key ? JSON.stringify(['b', 'b', 'stale', 1, null, {}, ['a']]) : null,
  );
  vi.stubGlobal('sessionStorage', { getItem });

  expect(useRouteCollapse(['a', 'b', '1']).collapsed).toEqual(new Set(['a', '1']));
  state = undefined;
  expect(useRouteCollapse(['1', 'b', 'a']).collapsed).toEqual(new Set(['1', 'a']));
  expect(getItem.mock.calls).toEqual([[key], [key]]);
});

it.each(['malformed JSON', 'non-array JSON', 'unavailable storage'])(
  'still lets the user open and collapse sections with %s',
  (scenario) => {
    function unavailable() {
      throw new Error('Storage unavailable');
    }

    vi.stubGlobal('sessionStorage', {
      getItem:
        scenario === 'unavailable storage'
          ? unavailable
          : () => (scenario === 'malformed JSON' ? '[' : '{"expanded":["a"]}'),
      setItem: scenario === 'unavailable storage' ? unavailable : vi.fn(),
    });
    const ids = ['a', 'b'];
    const route = () => useRouteCollapse(ids);

    expect(route().collapsed).toEqual(new Set(ids));
    route().toggle('a', false);
    expect(route().collapsed).toEqual(new Set(['b']));
    route().toggle('a', true);
    expect(route().collapsed).toEqual(new Set(ids));
    route().expandAll();
    expect(route().collapsed.size).toBe(0);
    route().collapseAll();
    expect(route().collapsed).toEqual(new Set(ids));
  },
);
