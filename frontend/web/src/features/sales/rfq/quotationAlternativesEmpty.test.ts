import { expect, it } from 'vitest';
import type { Rfq } from '../../../shared/api/bff';
import { quotationLineKey, selectQuotationAlternatives } from './quotationComparison';

it('не читает запросы при пустом выборе в обоих режимах и возвращает независимое множество', () => {
  let reads = 0;
  const rfq: Rfq = {
    revision: 1,
    inquiry_number: 'ENQ',
    route_segment: { id: 'sea', type: 'sea' },
    get input(): Rfq['input'] {
      reads += 1;
      return {
        id: 'request',
        inquiry_id: 'inquiry',
        route_segment_id: 'sea',
        title: 'request',
        status: 'ready',
        responsible_subject: 'author',
        quotes: [],
      };
    },
  };
  const items = [rfq];
  const previous = new Set(['вторая', 'первая']);

  for (const checked of [true, false]) {
    const result = selectQuotationAlternatives(previous, items, [], checked);
    expect(result).not.toBe(previous);
    expect([...result]).toEqual(['вторая', 'первая']);
    result.delete('вторая');
    result.add('новая');
    expect([...previous]).toEqual(['вторая', 'первая']);
    expect(reads).toBe(0);
  }
});

it('выбирает последнюю альтернативу услуги и снимает только известные ключи', () => {
  const rfq: Rfq = {
    revision: 1,
    inquiry_number: 'ENQ',
    route_segment: { id: 'sea', type: 'sea' },
    input: {
      id: 'request',
      inquiry_id: 'inquiry',
      route_segment_id: 'sea',
      title: 'request',
      status: 'ready',
      responsible_subject: 'author',
      quotes: ['a', 'b', 'c'].map((id) => ({
        id,
        title: id,
        supplier_id: id,
        lines: [
          {
            id: 'line',
            label_id: 'service',
            unit: 'container',
            quantity_milli: 1000,
            price: {
              price_minor: 10000,
              currency: 'USD',
              price_mode: 'net',
              vat_mode: 'exempt',
            },
          },
        ],
      })),
    },
  };
  const [a, b, c] = rfq.input.quotes.map((quote) => quotationLineKey(rfq, quote, quote.lines[0]));
  const previous = new Set([a, 'unknown']);
  const selected = selectQuotationAlternatives(previous, [rfq], [b, 'unknown', 'absent', c], true);
  expect([...selected]).toEqual(['unknown', c]);
  expect(selected.has('absent')).toBe(false);
  expect([...previous]).toEqual([a, 'unknown']);

  const deselected = selectQuotationAlternatives(selected, [rfq], ['unknown', c], false);
  expect([...deselected]).toEqual(['unknown']);
  expect([...selected]).toEqual(['unknown', c]);
  expect([...previous]).toEqual([a, 'unknown']);
});
