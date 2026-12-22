import { expect, it, vi } from 'vitest';
import type { Rfq } from '../../../shared/api/bff';
import { quotationLineKey, selectQuotationAlternatives } from './quotationComparison';

function request(id: string, segment: string, count: number): Rfq {
  return {
    revision: 1,
    inquiry_number: 'ENQ',
    route_segment: { id: segment, type: 'sea' },
    input: {
      id,
      inquiry_id: 'inquiry',
      route_segment_id: segment,
      title: id,
      status: 'ready',
      responsible_subject: 'author',
      quotes: ['a', 'b'].map((supplier) => ({
        id: supplier,
        title: supplier,
        supplier_id: supplier,
        lines: Array.from({ length: count }, (_, index) => ({
          id: `line-${index}`,
          label_id: `service-${index}`,
          unit: 'container',
          quantity_milli: 1000,
          price: {
            price_minor: 10000,
            currency: 'USD',
            price_mode: 'net',
            vat_mode: 'exempt',
          },
        })),
      })),
    },
  };
}

function quoteKeys(rfq: Rfq, index: number) {
  const quote = rfq.input.quotes[index];
  return quote.lines.map((line) => quotationLineKey(rfq, quote, line));
}

it('bounds lookup work linearly when replacing many distinct services', () => {
  const count = 128;
  const rfq = request('bulk', 'sea', count);
  const previous = new Set(quoteKeys(rfq, 0));
  const incoming = quoteKeys(rfq, 1);
  const rows = rfq.input.quotes.reduce((sum, quote) => sum + quote.lines.length, 0);
  const lookup = vi.spyOn(Map.prototype, 'get');
  let selected: Set<string>;
  let lookups: number;
  try {
    selected = selectQuotationAlternatives(previous, [rfq], incoming, true);
    lookups = lookup.mock.calls.length;
  } finally {
    lookup.mockRestore();
  }
  expect([...selected]).toEqual(incoming);
  expect(lookups).toBeLessThanOrEqual(2 * (rows + previous.size + incoming.length));
});

it('keeps untouched entries and orders winners by their last occurrence across RFQs', () => {
  const first = request('first', 'sea', 3);
  const second = request('second', 'sea', 3);
  const other = request('other', 'road', 1);
  const items = [first, second, other];
  const a = quoteKeys(first, 0);
  const b = quoteKeys(first, 1);
  const c = quoteKeys(second, 0);
  const [road] = quoteKeys(other, 0);
  const initial = [a[0], road, b[0], 'stale', a[2], b[2], a[1]];
  const previous = new Set(initial);
  const incoming = [b[0], 'unknown', c[0], b[1], c[0], 'stale'];
  const originalItems = structuredClone(items);
  const originalKeys = [...incoming];

  const selected = selectQuotationAlternatives(previous, items, incoming, true);

  expect([...selected]).toEqual([road, 'stale', a[2], b[2], b[1], c[0]]);
  expect([...previous]).toEqual(initial);
  expect(incoming).toEqual(originalKeys);
  expect(items).toEqual(originalItems);
});

it('moves a reselected key to the end and removes every competing initial alternative', () => {
  const rfq = request('one', 'sea', 2);
  const a = quoteKeys(rfq, 0);
  const b = quoteKeys(rfq, 1);
  const previous = new Set([a[0], b[0], a[1]]);
  const selected = selectQuotationAlternatives(previous, [rfq], [a[0], a[0]], true);
  expect([...selected]).toEqual([a[1], a[0]]);
  expect([...previous]).toEqual([a[0], b[0], a[1]]);
});

it('deselects only known requested keys and preserves the order of other alternatives', () => {
  const rfq = request('one', 'sea', 2);
  const a = quoteKeys(rfq, 0);
  const b = quoteKeys(rfq, 1);
  const initial = [a[0], 'stale', b[0], a[1]];
  const previous = new Set(initial);
  const incoming = [a[0], 'stale', a[0], 'unknown', b[1]];
  const selected = selectQuotationAlternatives(previous, [rfq], incoming, false);
  expect([...selected]).toEqual(['stale', b[0], a[1]]);
  expect([...previous]).toEqual(initial);
  expect(incoming).toEqual([a[0], 'stale', a[0], 'unknown', b[1]]);
});
