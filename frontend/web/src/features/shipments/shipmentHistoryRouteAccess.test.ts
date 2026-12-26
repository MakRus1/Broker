import { describe, expect, it } from 'vitest';
import { routeSegmentName } from './shipmentHistory';

describe('Подпись участка истории', () => {
  it('не читает маршрут при полной подписи из события, включая прежние значения', () => {
    const route = [{ id: 'a', type: 'road' }];
    Object.defineProperty(route, 0, {
      get() {
        throw new Error('Маршрут не должен читаться');
      },
    });
    const subject = { entity: 'route_segment', id: 'a' };
    const changes = [
      { field: 'position', kind: 'number' as const, subject, before: ['2'], after: ['3'] },
      { field: 'type', kind: 'code' as const, subject, before: ['sea'], after: [] },
    ];

    expect(routeSegmentName('a', changes, route, 'ru')).toBe('3 · Море');
  });

  it('дополняет отсутствующие поля из маршрута и сохраняет подпись удалённого участка', () => {
    const route = [{ id: 'a', type: 'road' }];
    const subject = { entity: 'route_segment', id: 'a' };
    const position = { field: 'position', kind: 'number' as const, subject, after: ['4'] };
    const type = { field: 'type', kind: 'code' as const, subject, after: ['sea'] };

    expect(routeSegmentName('a', [position], route, 'ru')).toBe('4 · Авто РФ');
    expect(routeSegmentName('a', [type], route, 'ru')).toBe('1 · Море');
    expect(routeSegmentName('b', [], route, 'ru')).toBe('(удалён)');
  });
});
