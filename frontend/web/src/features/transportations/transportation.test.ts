import type { HistoryChange } from '../../shared/api/bff';
import { isoDate } from '../../shared/dates/calendar';
import { historyValueText } from '../../shared/ui/record/HistoryChanges';
import { describe, expect, it } from 'vitest';
import {
  transportationHistoryFormat,
  containerNumberWarning,
  currentRouteSegmentId,
  transportationTitle,
  localDateTime,
  changedSegments,
  segmentSaveRequest,
  routePoint,
  utcDateTime,
} from './transportation';

const route_segment = {
  id: '11111111-1111-4111-8111-111111111111',
  mode: 'sea' as const,
  plan: {
    origin_name: 'Шанхай',
    origin_country: 'CN',
    destination_name: 'Владивосток',
    destination_country: 'RU',
    departure_date: isoDate('2026-10-21'),
    arrival_date: isoDate('2026-10-23'),
  },
};
const save = (stage: Parameters<typeof segmentSaveRequest>[2]) =>
  segmentSaveRequest('transportation', 1, stage);

describe('Маршрут и время', () => {
  it('сохраняет участок по ID и редакции без плана, фактов и данных поставки', () => {
    const result = segmentSaveRequest('transportation', 7, {
      ...route_segment,
      sea_unloading_date: isoDate('2026-10-24'),
      actual_departure_at: '2026-10-21T10:30:00Z',
    } as typeof route_segment);
    expect(result).toEqual({
      transportation_id: 'transportation',
      route_segment_id: route_segment.id,
      expected_revision: 7,
      sea_unloading_date: '2026-10-24',
    });
  });
  it('отправляет только изменённые участки', () => {
    const second = { ...route_segment, id: 'second', mode: 'road' as const };
    const before = [route_segment, second];
    expect(changedSegments(before, before)).toEqual([]);
    const changed = { ...second, contractor_id: 'carrier' };
    expect(changedSegments(before, [route_segment, changed])).toEqual([changed]);
  });
  it('переводит время из локального поля в UTC и обратно без сдвига', () => {
    const input = '2026-01-15T14:30';
    expect(localDateTime(utcDateTime(input))).toBe(input);
    expect(() => utcDateTime('')).toThrow();
  });
});

it.each(['2026-02-30T12:00', '2026-13-01T12:00', '2026-01-01T25:00', '0000-01-01T12:00'])(
  'отклоняет некорректную календарную дату %s',
  (value) => {
    expect(() => utcDateTime(value)).toThrow();
  },
);
it('не ограничивает год произвольным бизнес-диапазоном', () => {
  expect(localDateTime(utcDateTime('1111-11-11T11:11'))).toBe('1111-11-11T11:11');
  expect(localDateTime(utcDateTime('2030-01-01T12:00'))).toBe('2030-01-01T12:00');
});

it.each(['CSQU3054383', 'ABCD1234567', 'csqu3054383', '', '  '])(
  'номер %s не требует предупреждения',
  (value) => {
    expect(containerNumberWarning(value)).toBe('');
  },
);
it.each(['CSQU305438', 'CSQU30543833', 'АБВГ1234567', 'ожидается'])(
  'показывает подсказку для %s',
  (value) => {
    expect(containerNumberWarning(value)).not.toBe('');
  },
);
it('использует фактический номер контейнера и понятное название без номера', () => {
  expect(transportationTitle({ type: 'container', container_number: 'CSQU3054383' })).toBe(
    'CSQU3054383',
  );
  expect(transportationTitle({ type: 'container' })).toBe('Контейнер · Без номера');
  expect(transportationTitle({ type: 'air' })).toBe('Авиа · Без номера');
});

it('сохраняет календарные даты и выбранные станции ЖД без преобразования в UTC', () => {
  const rail = {
    origin_station: {
      id: '34996a7f-8d2d-1d6c-d1ec-75950190cc6d',
      esr_code: '000001',
      name: 'Станция',
      country_code: 'RU',
    },
    etd: isoDate('2030-01-01'),
    eta: isoDate('2030-01-03'),
    departure_date: isoDate('2020-01-01'),
    unloading_date: isoDate('2020-01-04'),
  };
  const stage = { ...route_segment, mode: 'rail' as const, rail };
  expect(save(stage).rail).toEqual(rail);
  expect(routePoint(stage, 'origin')).toEqual(rail.origin_station);
  expect(routePoint(stage, 'destination').name).toBe('');
});

it('берёт пункты автомобильного участка из плана поставки', () => {
  const stage = { ...route_segment, mode: 'road' as const };
  expect(routePoint(stage, 'origin')).toEqual({ name: 'Шанхай', country_code: 'CN' });
  expect(routePoint({ id: 'empty', mode: 'road' }, 'destination').name).toBe('');
});

it('читает морские и авиационные пункты из поставки и не отправляет их в редактирование перевозки', () => {
  const location = { id: 'port', kind: 'sea_port' as const, name: 'Порт', country_code: 'RU' };
  const stage = { ...route_segment, sea: { pol: location, eta: isoDate('2030-01-01') } };
  expect(routePoint(stage, 'origin').name).toBe('Порт');
  expect(save(stage)).not.toHaveProperty('sea');
  const air = {
    ...route_segment,
    mode: 'air' as const,
    air: { origin_airport: { ...location, kind: 'airport' as const }, flight_number: 'SU123' },
  };
  expect(routePoint(air, 'origin').name).toBe('Порт');
  expect(save(air)).not.toHaveProperty('air');
});

it('сохраняет поля автоучастков и не подставляет город или адрес', () => {
  const pickup = { ...route_segment, mode: 'pickup' as const };
  expect(save(pickup).pickup).toBeUndefined();
  const details = { delivery_city: 'Казань', delivery_address: 'Склад 2', driver: 'Иванов И. И.' };
  expect(save({ ...pickup, pickup: details }).pickup).toEqual(details);
  const road = { vehicle_number: 'А123АА', trailer_number: 'В456ВВ', cmr_number: 'CMR-1' };
  expect(
    save({ ...route_segment, mode: 'international_road', international_road: road })
      .international_road,
  ).toEqual(road);
});

it('отправляет заполненные погранпереходы в порядке следования', () => {
  const stage = { ...route_segment, mode: 'international_road' as const };
  const result = save({
    ...stage,
    international_road: { planned_border_crossings: ['  Первый переход ', '', 'Второй переход'] },
  });
  expect(result.international_road?.planned_border_crossings).toEqual([
    'Первый переход',
    'Второй переход',
  ]);
  const empty = save({ ...stage, international_road: { planned_border_crossings: [' '] } });
  expect(empty.international_road).toBeUndefined();
});

it('не называет пункты автомобильных участков станциями', async () => {
  const { routeDirection } = await import('./transportation');
  const unplanned = { id: route_segment.id };
  expect(routeDirection({ ...unplanned, mode: 'international_road' })).toBe(
    'Место погрузки не указано',
  );
  expect(
    routeDirection({ ...unplanned, mode: 'pickup', pickup: { delivery_city: 'Находка' } }),
  ).toBe('Находка');
  expect(routeDirection({ ...unplanned, mode: 'road' })).toBe('Место доставки не указано');
  expect(routeDirection({ ...route_segment, mode: 'road' })).toBe('Шанхай → Владивосток');
  expect(routeDirection({ id: route_segment.id, mode: 'rail' })).toBe(
    'Станция не выбрана → Станция не выбрана',
  );
});

it('localizes unnamed transportation titles and container hints', () => {
  expect(transportationTitle({ type: 'container', container_number: undefined }, 'en')).toBe(
    'Container · No number',
  );
  expect(transportationTitle({ type: 'container', container_number: 'ABCD1234567' }, 'en')).toBe(
    'ABCD1234567',
  );
  expect(containerNumberWarning('123', 'en')).toContain('4 Latin letters and 7 digits');
  expect(containerNumberWarning('ABCD1234567', 'en')).toBe('');
  expect(() => utcDateTime('invalid', 'en')).toThrow('Enter a valid date and time');
});

describe('Текущий участок перевозки', () => {
  const first = { ...route_segment, id: 'first' };
  const second = { ...route_segment, id: 'second' };
  const departure = '2026-10-21T10:00:00Z';
  const arrival = '2026-10-23T10:00:00Z';

  it('выделяет участок между фактическим отправлением и прибытием', () => {
    expect(currentRouteSegmentId([first, second])).toBeUndefined();
    expect(currentRouteSegmentId([{ ...first, actual_departure_at: departure }, second])).toBe(
      'first',
    );
  });

  it('не возвращается к предыдущему участку, если на следующем есть факт прибытия', () => {
    expect(
      currentRouteSegmentId([
        { ...first, actual_departure_at: departure },
        { ...second, actual_arrival_at: arrival },
      ]),
    ).toBeUndefined();
  });

  it('использует общие факты для международного авто', () => {
    const road = { ...first, mode: 'international_road' as const };
    const international_road = {
      departure_date: isoDate('2026-11-25'),
      unloading_date: isoDate('2026-11-26'),
    };
    expect(currentRouteSegmentId([{ ...road, international_road }, second])).toBeUndefined();
    expect(
      currentRouteSegmentId([
        { ...road, international_road, actual_departure_at: departure },
        second,
      ]),
    ).toBe('first');
  });
});

describe('История карточки', () => {
  it('подписывает тип и опасный груз, пустое поле — «Не указано»', () => {
    const text = (change: HistoryChange, values?: string[]) =>
      historyValueText(change, values, 'ru', transportationHistoryFormat);
    expect(text({ field: 'hazardous', kind: 'flag' }, ['false'])).toBe('Нет');
    expect(text({ field: 'hazardous', kind: 'flag' }, ['true'])).toBe('Да');
    expect(text({ field: 'container_number', kind: 'text' }, [])).toBe('Не указано');
    expect(text({ field: 'container_number', kind: 'text' }, ['CSQU3054383'])).toBe('CSQU3054383');
    expect(text({ field: 'type', kind: 'code' }, ['container'])).not.toBe('container');
  });
});
