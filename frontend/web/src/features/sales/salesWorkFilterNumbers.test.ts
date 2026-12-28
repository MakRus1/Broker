import { describe, expect, it } from 'vitest';
import type { ColumnFilter } from '../registry/registryFilters';
import { CalendarDate } from '../../shared/dates/CalendarDate';
import { hasWorkFilter, toggleWorkFilter } from './salesWorkFilterState';

describe('числовые условия быстрых фильтров', () => {
  it('сравнивает оператор и обе границы независимо от порядка свойств', () => {
    const filter: ColumnFilter = {
      field: 'amount',
      number: { op: 'between', value: 10, to: 20 },
    };
    expect(
      hasWorkFilter([filter], {
        field: 'amount',
        number: { to: 20, value: 10, op: 'between' },
      }),
    ).toBe(true);
    expect(hasWorkFilter([filter], { field: 'amount' })).toBe(false);
    expect(
      hasWorkFilter([filter], { field: 'amount', number: { op: 'ge', value: 10, to: 20 } }),
    ).toBe(false);
    expect(
      hasWorkFilter([filter], {
        field: 'amount',
        number: { op: 'between', value: 11, to: 20 },
      }),
    ).toBe(false);
    expect(
      hasWorkFilter([filter], {
        field: 'amount',
        number: { op: 'between', value: 10, to: 21 },
      }),
    ).toBe(false);
    expect(hasWorkFilter([filter], { field: 'amount', number: { op: 'between', value: 10 } })).toBe(
      false,
    );
  });

  it('сравнивает упорядоченные валюты и вложенные числовые условия', () => {
    const filter: ColumnFilter = {
      field: 'price',
      money: [
        { currency: 'USD', number: { op: 'between', value: 10, to: 20 } },
        { currency: 'EUR' },
      ],
    };
    expect(
      hasWorkFilter([filter], {
        field: 'price',
        money: [
          { number: { to: 20, value: 10, op: 'between' }, currency: 'USD' },
          { currency: 'EUR' },
        ],
      }),
    ).toBe(true);
    expect(hasWorkFilter([filter], { field: 'price', money: [] })).toBe(false);
    expect(hasWorkFilter([{ field: 'price' }], { field: 'price', money: [] })).toBe(false);
    expect(hasWorkFilter([{ field: 'price', money: [] }], { field: 'price' })).toBe(false);
    expect(
      hasWorkFilter([filter], {
        field: 'price',
        money: [
          { currency: 'EUR', number: { op: 'between', value: 10, to: 20 } },
          { currency: 'USD' },
        ],
      }),
    ).toBe(false);
    expect(
      hasWorkFilter([filter], {
        field: 'price',
        money: [
          { currency: 'USD', number: { op: 'between', value: 10, to: 21 } },
          { currency: 'EUR' },
        ],
      }),
    ).toBe(false);
    expect(
      hasWorkFilter([filter], {
        field: 'price',
        money: [{ currency: 'USD' }, { currency: 'EUR' }],
      }),
    ).toBe(false);
  });

  it('заменяет отличающееся условие и снимает совпадающее, сохраняя остальные поля', () => {
    const other: ColumnFilter = { field: 'stage', values: ['active'] };
    const current: ColumnFilter = { field: 'amount', number: { op: 'ge', value: 10 } };
    const next: ColumnFilter = { field: 'amount', number: { op: 'ge', value: 20 } };
    expect(toggleWorkFilter([other, current], next)).toEqual([other, next]);
    expect(toggleWorkFilter([other, next], next)).toEqual([other]);
  });

  it('сохраняет сравнение дат и значений и игнорирует подписи', () => {
    const filter: ColumnFilter = {
      field: 'stage',
      values: ['a'],
      labels: { a: 'Первая' },
      date_from: CalendarDate.fromISO('2025-01-01'),
    };
    expect(
      hasWorkFilter([filter], {
        field: 'stage',
        values: ['a'],
        labels: { a: 'Другая' },
        date_from: CalendarDate.fromISO('2025-01-01'),
      }),
    ).toBe(true);
    expect(hasWorkFilter([filter], { ...filter, values: ['b'] })).toBe(false);
    expect(
      hasWorkFilter([filter], { ...filter, date_from: CalendarDate.fromISO('2025-01-02') }),
    ).toBe(false);
  });
});
