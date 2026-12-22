import type { RfqQuoteLine } from '../../../shared/api/bff';
import { expect, it } from 'vitest';
import { comparableQuotationServices } from './quotationComparison';

it('bounds the number of previously grouped rows copied for a large matching group', () => {
  const firstLine: RfqQuoteLine = {
    id: 'first',
    label_id: 'freight',
    label_name: 'Фрахт',
    unit: 'container',
    quantity_milli: 1500,
    price: { price_minor: 101, currency: 'RUB', price_mode: 'net', vat_mode: 'exempt' },
  };
  const repeatedLine = { ...firstLine, id: 'repeat', label_name: 'Другое название' };
  const lines = [firstLine, ...Array.from({ length: 255 }, () => repeatedLine)];
  const differentLabel = { ...firstLine, id: 'label', label_id: 'handling' };
  const differentUnit = { ...firstLine, id: 'unit', unit: 'transportation' as const };
  const differentQuantity = { ...firstLine, id: 'quantity', quantity_milli: 1000 };
  const otherLines = [differentLabel, repeatedLine, differentUnit, differentQuantity];
  Object.freeze(lines);
  Object.freeze(otherLines);
  const quotes = [
    { id: 'a', title: 'A', supplier_id: 'a', lines },
    { id: 'b', title: 'B', supplier_id: 'b', lines: otherLines },
  ];

  const mapSet = Map.prototype.set;
  let groupedRowReads = 0;
  let services: ReturnType<typeof comparableQuotationServices>;
  try {
    Map.prototype.set = function (this: Map<unknown, unknown>, key: unknown, value: unknown) {
      if (key === 'a' && Array.isArray(value) && value !== lines) {
        // Spread, slice, concat and indexed loops all read the stored row indices.
        value = new Proxy(value, {
          get(target, property, receiver) {
            if (typeof property === 'string' && /^(0|[1-9]\d*)$/.test(property)) {
              groupedRowReads += 1;
            }
            return Reflect.get(target, property, receiver);
          },
        });
      }
      return mapSet.call(this, key, value);
    };
    services = comparableQuotationServices(quotes);
  } finally {
    Map.prototype.set = mapSet;
  }

  expect(groupedRowReads).toBeLessThanOrEqual(lines.length);
  expect(services.map(({ key }) => key)).toEqual([
    JSON.stringify(['freight', 'container', 1500]),
    JSON.stringify(['handling', 'container', 1500]),
    JSON.stringify(['freight', 'transportation', 1500]),
    JSON.stringify(['freight', 'container', 1000]),
  ]);
  const [service, labelService, unitService, quantityService] = services;
  expect(service.name).toBe('Фрахт');
  expect([...service.lines.keys()]).toEqual(['a', 'b']);
  expect(service.lines.get('a')).toEqual(lines);
  expect(service.lines.get('a')).not.toBe(lines);
  expect(service.lines.get('b')).toEqual([repeatedLine]);
  expect(service.lines.get('b')).not.toBe(otherLines);
  expect(labelService.lines).toEqual(new Map([['b', [differentLabel]]]));
  expect(unitService.lines).toEqual(new Map([['b', [differentUnit]]]));
  expect(quantityService.lines).toEqual(new Map([['b', [differentQuantity]]]));
});
