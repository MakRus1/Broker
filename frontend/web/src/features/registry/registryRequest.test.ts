import { describe, expect, it } from 'vitest';
import { CalendarDate } from '../../shared/dates/CalendarDate';
import { restoreShipmentQuery } from './registryQueryPreferences';
import { registryRequest } from './registryFilters';
import { initialShipmentQuery } from '../shipments/shipmentRegistry';
import { initialRegistryQuery } from '../transportations/transportationRegistry';

describe('тело запроса реестра', () => {
  it('передаёт курсор и все условия через filters', () => {
    const cursor = { id: 'id', text_value: 'mscu', scope: 'scope' };
    const filters = [
      { field: 'container_number', query: 'mscu' },
      { field: 'hazardous', values: ['false'] },
      { field: 'type', values: ['air'] },
    ];
    expect(registryRequest({ ...initialRegistryQuery, filters }, { cursor })).toEqual({
      ...initialRegistryQuery,
      filters,
      cursor,
      limit: 50,
    });
  });
  it('новый запрос начинает с первой страницы', () => {
    expect(registryRequest(initialRegistryQuery)).not.toHaveProperty('cursor');
  });
  it('сериализует календарные даты без времени и часового пояса', () => {
    const date = CalendarDate.fromISO('2026-01-15');
    const request = registryRequest({
      ...initialShipmentQuery,
      filters: [{ field: 'shipment_date', date_from: date, date_to: date }],
    });
    expect(JSON.parse(JSON.stringify(request))).toMatchObject({
      filters: [{ field: 'shipment_date', date_from: '2026-01-15', date_to: '2026-01-15' }],
    });
    expect(date.toDisplayString()).toBe('15.01.2026');
  });
  it('передаёт группы маршрута без подписей UI', () => {
    const route_filters = [
      { filters: [{ field: 'destination_station', values: ['uuid'], labels: { uuid: 'Москва' } }] },
    ];
    expect(registryRequest({ ...initialRegistryQuery, route_filters }).route_filters).toEqual([
      { filters: [{ field: 'destination_station', values: ['uuid'] }] },
    ]);
  });
  it('сохраняет группы маршрута в настройках и запросе реестра', () => {
    const route_filters = [{ filters: [{ field: 'mode', values: ['sea'] }] }];
    const restored = restoreShipmentQuery({ ...initialShipmentQuery, route_filters });
    expect(restored.route_filters).toEqual(route_filters);
    expect(registryRequest(restored).route_filters).toEqual(route_filters);
  });
  it('добавляет фильтры области и параметры реестра', () => {
    const scope = { key: 'c1', filters: [{ field: 'counterparty_id', values: ['c1'] }] };
    expect(
      registryRequest(
        {
          sort: 'number',
          descending: false,
          filters: [{ field: 'counterparty_id', values: ['x'] }],
        },
        { scope, params: { kind: 'receipt' }, limit: 10 },
      ),
    ).toEqual({
      sort: 'number',
      descending: false,
      kind: 'receipt',
      filters: [{ field: 'counterparty_id', values: ['c1'] }],
      limit: 10,
    });
  });
});
