import { describe, expect, it } from 'vitest';
import { translate } from '../../../../shared/i18n/catalog';
import { shipmentHistoryFormat } from './shipmentHistory';

const subject = { entity: 'route_segment', id: 'a' };

describe('Морские документы в истории поставки', () => {
  it.each(['ru', 'en'] as const)(
    'переводит известные статусы и сохраняет остальные (%s)',
    (locale) => {
      const values = ['constructor', 'placed', 'toString', 'confirmed', '__proto__', 'pending'];
      const change = { field: 'sea.booking.status', kind: 'code' as const, subject, after: values };

      expect(shipmentHistoryFormat(change, values, locale)).toBe(
        [
          'constructor',
          translate(locale, 'route.documents.placed'),
          'toString',
          translate(locale, 'route.documents.confirmed'),
          '__proto__',
          'pending',
        ].join(', '),
      );
    },
  );

  it.each(['ru', 'en'] as const)('переводит плечи и сохраняет части документов (%s)', (locale) => {
    const values = ['constructor · ocean · toString', '__proto__ · feeder · coastal'];
    const change = { field: 'sea.documents', kind: 'list' as const, subject, after: values };
    const ocean = translate(locale, 'route.documents.ocean');
    const feeder = translate(locale, 'route.documents.feeder');

    expect(shipmentHistoryFormat(change, values, locale)).toBe(
      `constructor · ${ocean} · toString\n__proto__ · ${feeder} · coastal`,
    );
  });

  it('возвращает undefined для изменений вне участка маршрута', () => {
    const values = ['constructor', 'confirmed'];
    const change = {
      field: 'sea.booking.status',
      kind: 'code' as const,
      subject: { entity: 'shipment', id: 'a' },
      after: values,
    };

    expect(shipmentHistoryFormat(change, values, 'ru')).toBeUndefined();
  });
});
