import { describe, expect, it } from 'vitest';
import { replaceFilters, type ColumnFilter } from './registryFilters';

describe('replaceFilters', () => {
  it('reads a linear number of elements on long lists with no matches', () => {
    const size = 1024;
    let filterReads = 0;
    let fieldReads = 0;
    const current: ColumnFilter[] = Array.from({ length: size }, (_, index) => ({
      get field() {
        filterReads += 1;
        return `current-${index}`;
      },
    }));
    const fields = new Proxy(
      Array.from({ length: size * 2 }, (_, index) => `replacement-${index}`),
      {
        get(target, property, receiver) {
          if (typeof property === 'string' && /^\d+$/.test(property)) fieldReads += 1;
          return Reflect.get(target, property, receiver);
        },
      },
    );
    const next = [{ field: 'replacement-0', query: 'new' }];

    const result = replaceFilters(current, fields, next);

    expect(filterReads).toBeLessThanOrEqual(current.length);
    expect(fieldReads).toBeLessThanOrEqual(fields.length);
    expect(result).toEqual([...current, ...next]);
  });

  it('removes all matches and preserves the order and duplicates of the other conditions', () => {
    const keep = Object.freeze({ field: 'status', query: 'open' });
    const date = Object.freeze({ field: 'date', empty: true });
    const first = Object.freeze({ field: 'owner', query: 'first' });
    const second = Object.freeze({ field: 'owner', query: 'second' });
    const current = [
      Object.freeze({ field: 'owner', query: 'old' }),
      keep,
      date,
      Object.freeze({ field: 'team', query: 'old' }),
      keep,
      Object.freeze({ field: 'owner', query: 'older' }),
    ];
    const fields = ['owner', 'team', 'owner'];
    const next = [first, second, first];
    Object.freeze(current);
    Object.freeze(fields);
    Object.freeze(next);

    const expected = [keep, date, keep, first, second, first];
    const result = replaceFilters(current, fields, next);

    expect(result).toHaveLength(expected.length);
    expected.forEach((filter, index) => expect(result[index]).toBe(filter));
  });

  it('handles empty current filters, replacement fields, and new filters', () => {
    const current = [{ field: 'owner', query: 'old' }];
    const next = [{ field: 'owner', query: 'new' }];

    expect(replaceFilters([], [], [])).toEqual([]);
    expect(replaceFilters([], ['owner'], next)).toEqual(next);
    expect(replaceFilters(current, [], next)).toEqual([...current, ...next]);
    expect(replaceFilters(current, ['owner'], [])).toEqual([]);
  });
});
