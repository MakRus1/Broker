import { describe, expect, it } from 'vitest';
import { CalendarDate } from '../../shared/dates/CalendarDate';
import type { ColumnFilter } from '../registry/registryFilters';
import { hasWorkFilter } from './salesWorkFilterState';

describe('work filter value comparison', () => {
  it('reads each expected value only once across a long list', () => {
    let reads = 0;
    const values = new Proxy(['a', 'b', 'a'], {
      get(target, property, receiver) {
        if (property === '0' || property === '1' || property === '2') reads += 1;
        return Reflect.get(target, property, receiver);
      },
    });
    const filters = Array.from({ length: 500 }, () => ({ field: 'stage', values: ['other'] }));
    filters.push({ field: 'stage', values: ['a', 'b', 'a'] });
    expect(hasWorkFilter(filters, { field: 'stage', values })).toBe(true);
    expect(reads).toBe(3);
    reads = 0;
    filters[500] = { field: 'stage', values };
    expect(hasWorkFilter(filters, { field: 'stage', values })).toBe(true);
    expect(reads).toBeLessThanOrEqual(3);
  });

  it('preserves missing values, ordering, duplicates, dates and early termination', () => {
    expect(hasWorkFilter([{ field: 'stage', values: [] }], { field: 'stage' })).toBe(false);
    expect(
      hasWorkFilter([{ field: 'stage', values: ['a', 'b'] }], {
        field: 'stage',
        values: ['b', 'a'],
      }),
    ).toBe(false);
    expect(
      hasWorkFilter([{ field: 'stage', values: ['a'] }], { field: 'stage', values: ['a', 'a'] }),
    ).toBe(false);
    const date = CalendarDate.fromISO('2026-01-01');
    const expected: ColumnFilter = { field: 'date', date_from: date, empty: true, query: 'x' };
    const filters: ColumnFilter[] = [
      { ...expected, date_from: CalendarDate.fromISO('2026-01-02') },
      { ...expected, date_from: CalendarDate.fromISO('2026-01-01') },
    ];
    Object.defineProperty(filters, 2, {
      get: () => {
        throw new Error('continued after match');
      },
    });
    expect(hasWorkFilter(filters, expected)).toBe(true);
    expect(hasWorkFilter(filters.slice(0, 1), expected)).toBe(false);
  });
});
