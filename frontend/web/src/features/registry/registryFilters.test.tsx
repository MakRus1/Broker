import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { CalendarDate } from '../../shared/dates/CalendarDate';
import {
  filterRequest,
  formatScaledNumber,
  parseScaledNumber,
  restoreColumnFilters,
  splitFilterValues,
  replaceFilters,
} from './registryFilters';
import { restoreColumns } from './registryPreferences';
import { RegistryTable } from './RegistryTable';
import { filterLabel, type ColumnFilterController } from './RegistryColumnFilters';
describe('фильтры заголовков реестра', () => {
  it('переводит введённое число в целые единицы API и обратно', () => {
    expect(parseScaledNumber('1 234,5', 2)).toBe(123450);
    expect(parseScaledNumber('0.125', 3)).toBe(125);
    expect(parseScaledNumber('-7', 0)).toBe(-7);
    expect(parseScaledNumber('1,234', 2)).toBeUndefined();
    expect(parseScaledNumber('abc', 2)).toBeUndefined();
    expect(parseScaledNumber('', 2)).toBeUndefined();
    expect(formatScaledNumber(123450, 2, 'en')).toBe('1,234.5');
    expect(formatScaledNumber(5, 2, 'en')).toBe('0.05');
    expect(formatScaledNumber(-2000, 3, 'en')).toBe('-2');
  });
  it('восстанавливает только корректные условия по числу', () => {
    expect(
      restoreColumnFilters([{ field: 'total_minor', number: { op: 'between', value: 1, to: 5 } }]),
    ).toEqual([{ field: 'total_minor', number: { op: 'between', value: 1, to: 5 } }]);
    expect(
      restoreColumnFilters([{ field: 'total_minor', number: { op: 'between', value: 1 } }]),
    ).toBeUndefined();
    expect(
      restoreColumnFilters([{ field: 'total_minor', number: { op: 'like', value: 1 } }]),
    ).toBeUndefined();
    expect(
      restoreColumnFilters([{ field: 'total_minor', number: { op: 'gt', value: 1.5 } }]),
    ).toBeUndefined();
  });
  it('восстанавливает условия по сумме с валютой и подписывает их через «или»', () => {
    const money = [
      { currency: 'RUB', number: { op: 'gt' as const, value: 10000000 } },
      { currency: 'USD' },
      { number: { op: 'between' as const, value: 100, to: 500 } },
    ];
    expect(restoreColumnFilters([{ field: 'total_minor', money }])).toEqual([
      { field: 'total_minor', money },
    ]);
    for (const invalid of [[], [{}], [{ currency: 'rub' }], [{ number: { op: 'gt' } }]])
      expect(restoreColumnFilters([{ field: 'total_minor', money: invalid }])).toBeUndefined();
    const field = {
      id: 'total_minor',
      label: 'Сумма',
      kind: 'money' as const,
      sortable: true,
      scale: 2,
      currency_field: 'currency',
      case_insensitive: false,
    };
    expect(filterLabel(field, { field: 'total_minor', money }, 'en')).toBe(
      'RUB > 100,000 or USD or Any currency 1 — 5',
    );
  });
  it('разбирает вставку из Excel и сохраняет значения со пробелами', () => {
    expect(splitFilterValues('S-1\tS-2\nS-1; ABC 25, S-3')).toEqual([
      'S-1',
      'S-2',
      'ABC 25',
      'S-3',
    ]);
  });
  it('сохраняет типы дат и не отправляет подписи значений в сервис', () => {
    const decoded = restoreColumnFilters([
      { field: 'shipment_date', date_from: '2026-01-01' },
      { field: 'number', values: ['s-2'], labels: { 's-2': 'S-2' } },
    ])!;
    expect(decoded[0].date_from).toBeInstanceOf(CalendarDate);
    expect(filterRequest(decoded)?.[1]).not.toHaveProperty('labels');
    expect(
      restoreColumnFilters([{ field: 'shipment_date', date_from: '2026-02-30' }]),
    ).toBeUndefined();
  });
  it('применяет условие одного поля, сохраняя условия других полей и сортировку', () => {
    const query = {
      sort: 'number',
      descending: true,
      filters: [
        { field: 'number', values: ['s-1'] },
        { field: 'status', values: ['Новая'] },
      ],
    };
    const updated = {
      ...query,
      filters: replaceFilters(
        query.filters,
        ['number'],
        [{ field: 'number', values: ['s-2', 's-3'] }],
      ),
    };
    expect(updated.sort).toBe('number');
    expect(updated.descending).toBe(true);
    expect(updated.filters).toEqual([
      { field: 'status', values: ['Новая'] },
      { field: 'number', values: ['s-2', 's-3'] },
    ]);
  });
  it('скрытие столбца не сбрасывает фильтр или сортировку и оставляет видимый индикатор', () => {
    const definitions = [
      { id: 'number', labelKey: 'field.shipment' as const, width: 180, render: () => '' },
      { id: 'status', labelKey: 'field.status' as const, width: 180, render: () => '' },
    ];
    const query = {
      sort: 'number',
      descending: true,
      filters: [{ field: 'number', values: ['s-2'], labels: { 's-2': 'S-2' } }],
    };
    const original = JSON.stringify(query);
    const columns = restoreColumns([{ id: 'number', visible: false, width: 180 }], definitions);
    const controller: ColumnFilterController = {
      fields: [
        {
          id: 'number',
          label: 'Поставка',
          kind: 'values',
          sortable: true,
          case_insensitive: false,
        },
      ],
      ...query,
      failure: '',
      change: () => {},
      order: () => {},
      values: async () => ({ values: [] }),
    };
    const html = renderToStaticMarkup(
      <RegistryTable
        items={[]}
        definitions={definitions}
        columns={{
          columns,
          definitions,
          setColumns: () => {},
          newColumns: [],
          acknowledgeColumns: () => {},
          guidanceKey: '',
        }}
        sort={query.sort}
        descending={query.descending}
        onSort={() => {}}
        onOpen={() => {}}
        filters={controller}
      />,
    );
    expect(JSON.stringify(query)).toBe(original);
    expect(html).toContain('скрытый столбец');
    expect(html).toContain('S-2');
    expect(html).toContain('Порядок:');
    expect(html).not.toContain('data-column="number"');
  });
});
