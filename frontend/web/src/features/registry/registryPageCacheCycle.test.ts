import { describe, expect, it } from 'vitest';
import { RegistryPageCache, RegistryPageChanged } from './registryPageCache';

describe('registry cursor cycles', () => {
  it('rejects an earlier cursor without changing the cache and continues with a new one', () => {
    const cache = new RegistryPageCache<{ id: string }, { position: string }>();
    cache.append({ items: [{ id: '1' }], next_cursor: { position: 'A' } });
    cache.append({ items: [{ id: '2' }], next_cursor: { position: 'B' } });
    const pages = [...cache.pages];
    const rows = [...cache.rows];

    expect(() => cache.append({ items: [{ id: '3' }], next_cursor: { position: 'A' } })).toThrow(
      RegistryPageChanged,
    );
    expect(cache.pages).toEqual(pages);
    expect(cache.rows).toEqual(rows);
    expect(cache.next).toEqual({ position: 'B' });
    expect(cache.items).toEqual([{ id: '1' }, { id: '2' }]);

    cache.append({ items: [{ id: '3' }], next_cursor: { position: 'C' } });
    cache.append({ items: [{ id: '4' }], next_cursor: null });
    expect(cache.rows).toEqual([{ id: '1' }, { id: '2' }, { id: '3' }, { id: '4' }]);
    expect(cache.more).toBe(false);
    expect(cache.next).toBeUndefined();
  });

  it('does not reserve a cursor when duplicate rows are rejected and isolates instances', () => {
    const first = new RegistryPageCache<{ id: string }, { position: string }>();
    const second = new RegistryPageCache<{ id: string }, { position: string }>();
    first.append({ items: [{ id: '1' }], next_cursor: { position: 'A' } });
    expect(() => first.append({ items: [{ id: '1' }], next_cursor: { position: 'B' } })).toThrow(
      RegistryPageChanged,
    );
    first.append({ items: [{ id: '2' }], next_cursor: { position: 'B' } });
    second.append({ items: [{ id: '1' }], next_cursor: { position: 'A' } });
    second.append({ items: [{ id: '2' }], next_cursor: { position: 'B' } });
    expect(first.rows).toEqual(second.rows);
    expect(second.next).toEqual({ position: 'B' });
  });
});
