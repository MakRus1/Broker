import { describe, expect, it } from 'vitest';
import { historyValueText } from '../../shared/ui/record/HistoryChanges';
import { shipmentHistoryFields, shipmentHistoryFormat } from './shipmentHistory';

describe('История поставки', () => {
  it('подписывает поля поставки, плановых позиций и участков, которые отдаёт сервер', () => {
    // 14 полей поставки, 3 — позиции, номер участка и 33 поля участка.
    expect(Object.keys(shipmentHistoryFields)).toHaveLength(14 + 3 + 1 + 33);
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
});
