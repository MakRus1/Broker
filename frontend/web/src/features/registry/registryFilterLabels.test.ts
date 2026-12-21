import { describe, expect, it } from 'vitest';
import { registryRequest, restoreColumnFilters } from './registryFilters';

describe('restoring saved filter labels', () => {
  it('keeps only valid selected labels among many unrelated entries and omits labels from requests', () => {
    const otherLabels = Object.fromEntries(
      Array.from({ length: 10_000 }, (_, index) => [`other-${index}`, 'Посторонняя подпись']),
    );
    const maxLengthText = 'я'.repeat(2000);
    const values = [
      'second',
      'first',
      '__proto__',
      'invalid',
      'oversized',
      ...Array.from({ length: 194 }, (_, index) => `selected-${index}`),
    ];
    const filters = restoreColumnFilters([
      {
        field: 'status',
        values: ['second', ...values],
        labels: {
          ...otherLabels,
          first: maxLengthText,
          second: 'Второй',
          ['__proto__']: 'Особое значение',
          invalid: 42,
          oversized: `${maxLengthText}я`,
        },
      },
    ]);

    expect(filters).toStrictEqual([
      {
        field: 'status',
        values,
        labels: { first: maxLengthText, second: 'Второй', ['__proto__']: 'Особое значение' },
      },
    ]);
    expect(Object.keys(filters?.[0]?.labels ?? {})).toEqual(['first', 'second', '__proto__']);
    const requestFilters = [{ field: 'status', values }];
    const filtersForRoute = filters ?? [];
    expect(registryRequest({ filters, route_filters: [{ filters: filtersForRoute }] })).toEqual({
      filters: requestFilters,
      route_filters: [{ filters: requestFilters }],
      limit: 50,
    });
  });

  it('enforces value limits before deduplicating', () => {
    const maxLengthValue = 'я'.repeat(2000);
    expect(restoreColumnFilters([{ field: 'status', values: [maxLengthValue] }])).toEqual([
      { field: 'status', values: [maxLengthValue] },
    ]);
    expect(
      restoreColumnFilters([{ field: 'status', values: Array(201).fill('same') }]),
    ).toBeUndefined();
    expect(
      restoreColumnFilters([{ field: 'status', values: [`${maxLengthValue}я`] }]),
    ).toBeUndefined();
  });

  it('restores an empty label object when no values are selected', () => {
    const labels = { first: 'Первый' };
    expect(
      restoreColumnFilters([
        { field: 'status', labels },
        { field: 'category', values: [], labels },
      ]),
    ).toStrictEqual([
      { field: 'status', labels: {} },
      { field: 'category', values: [], labels: {} },
    ]);
  });
});
