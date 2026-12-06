import { describe, expect, it } from 'vitest';
import { historyValueText } from '../../shared/ui/record/HistoryChanges';
import { routeSegmentName, shipmentHistoryFields, shipmentHistoryFormat } from './shipmentHistory';

describe('История поставки', () => {
  it('подписывает поля поставки, плановых позиций и участков, которые отдаёт сервер', () => {
    // 15 полей поставки, 3 — позиции, включение и номер участка, 33 поля участка.
    expect(Object.keys(shipmentHistoryFields)).toHaveLength(15 + 3 + 2 + 33);
  });
  it('показывает тип участка, статус букинга и плечо коносамента словами', () => {
    const segment = { entity: 'route_segment', id: 'a' };
    const text = (field: string, kind: 'code' | 'list', values: string[]) =>
      historyValueText(
        { field, kind, subject: segment, after: values },
        values,
        'ru',
        shipmentHistoryFormat,
      );
    expect(text('type', 'code', ['sea'])).toBe('Море');
    expect(text('sea.booking.status', 'code', ['confirmed'])).toBe('Подтверждён');
    expect(text('sea.documents', 'list', ['OCEAN-42 · 2026-10-01 · ocean'])).toBe(
      'OCEAN-42 · 2026-10-01 · Океанское',
    );
    expect(text('sea.documents', 'list', [])).toBe('Не указано');
  });
  it('называет участок по номеру и типу из события, иначе — по текущему маршруту', () => {
    const route = [{ id: 'a', type: 'road' }];
    const on = (id: string) => ({ entity: 'route_segment', id });
    const changes = [
      { field: 'position', kind: 'number' as const, subject: on('b'), before: ['3'], after: [] },
      { field: 'type', kind: 'code' as const, subject: on('b'), before: ['sea'], after: [] },
    ];
    expect(routeSegmentName('b', changes, route, 'ru')).toBe('3 · Море');
    expect(routeSegmentName('a', changes, route, 'ru')).toBe('1 · Авто РФ');
    expect(routeSegmentName('c', [], route, 'ru')).toBe('(удалён)');
  });
});
