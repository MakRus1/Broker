import { describe, expect, it } from 'vitest';
import { routePoint } from './transportation';

describe('Пункты маршрута', () => {
  it.each(['road', 'pickup'] as const)(
    'не читает станции для участка %s и выбирает план и доставку',
    (mode) => {
      let railReads = 0;
      const segment = {
        id: 'segment',
        mode,
        plan: {
          origin_name: 'Москва',
          origin_country: 'RU',
          destination_name: 'Тверь',
          destination_country: 'RU',
        },
        pickup: { delivery_city: 'Казань', delivery_country: 'RU', delivery_address: 'Склад' },
        get rail() {
          railReads += 1;
          return undefined;
        },
      };

      expect(routePoint(segment, 'origin')).toEqual({ name: 'Москва', country_code: 'RU' });
      expect(routePoint(segment, 'destination')).toEqual({ name: 'Казань', country_code: 'RU' });
      expect(railReads).toBe(0);

      const withoutPickup = {
        id: segment.id,
        mode,
        plan: segment.plan,
        get rail() {
          railReads += 1;
          return undefined;
        },
      };
      expect(routePoint(withoutPickup, 'destination')).toEqual({
        name: 'Тверь',
        country_code: 'RU',
      });
      expect(railReads).toBe(0);
    },
  );

  it.each(['rail', 'international_rail'] as const)(
    'выбирает станции и возвращает пустые пункты при их отсутствии для %s',
    (mode) => {
      const origin = { id: 'origin', esr_code: '000001', name: 'Первая', country_code: 'RU' };
      const destination = {
        id: 'destination',
        esr_code: '000002',
        name: 'Вторая',
        country_code: 'RU',
      };
      const segment = {
        id: 'segment',
        mode,
        rail: { origin_station: origin, destination_station: destination },
      };

      expect(routePoint(segment, 'origin')).toEqual(origin);
      expect(routePoint(segment, 'destination')).toEqual(destination);
      expect(routePoint({ id: 'empty', mode }, 'origin')).toEqual({ name: '', country_code: '' });
      expect(routePoint({ id: 'empty', mode }, 'destination')).toEqual({
        name: '',
        country_code: '',
      });
    },
  );
});
