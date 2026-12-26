import { describe, expect, it } from 'vitest';
import { hasWorkFilter, toggleWorkFilter } from './salesWorkFilterState';

function trackedValues(value: string) {
  let reads = 0;
  const values = new Proxy([value], {
    get(target, property, receiver) {
      if (property === '0') reads += 1;
      return Reflect.get(target, property, receiver);
    },
  });
  return { values, reads: () => reads };
}

describe('work filter prechecks', () => {
  it('does not serialize either values array when empty differs', () => {
    const actual = trackedValues('a');
    const expected = trackedValues('a');
    expect(
      hasWorkFilter([{ field: 'stage', empty: true, values: actual.values }], {
        field: 'stage',
        empty: false,
        values: expected.values,
      }),
    ).toBe(false);
    expect(actual.reads()).toBe(0);
    expect(expected.reads()).toBe(0);
  });

  it('does not serialize either values array when query differs', () => {
    const actual = trackedValues('a');
    const expected = trackedValues('a');
    expect(
      hasWorkFilter([{ field: 'stage', query: 'first', values: actual.values }], {
        field: 'stage',
        query: 'second',
        values: expected.values,
      }),
    ).toBe(false);
    expect(actual.reads()).toBe(0);
    expect(expected.reads()).toBe(0);
  });

  it('continues searching and toggles a matching filter', () => {
    const expected = { field: 'stage', query: 'yes', values: ['a', 'b'] };
    const other = { field: 'owner', values: ['c'] };
    const filters = [
      { field: 'stage', query: 'no', values: ['a', 'b'] },
      { field: 'stage', query: 'yes', values: ['b', 'a'] },
      { field: 'stage', query: 'yes', values: ['a', 'b'] },
      other,
    ];
    expect(hasWorkFilter(filters, expected)).toBe(true);
    expect(toggleWorkFilter(filters, expected)).toEqual([other]);
    expect(toggleWorkFilter([other], expected)).toEqual([other, expected]);
  });
});
