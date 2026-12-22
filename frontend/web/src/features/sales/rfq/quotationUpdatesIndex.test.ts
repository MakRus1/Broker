import { expect, it } from 'vitest';
import type { Rfq } from '../../../shared/api/bff';
import { isoDate } from '../../../shared/dates/calendar';
import { quotationLines } from './quotationImport';
import { quotationUpdates } from './quotationUpdates';

const date = '2026-11-22';
const rfq: Rfq = {
  revision: 1,
  inquiry_number: 'ENQ',
  route_segment: { id: 'sea', type: 'sea' },
  input: {
    id: 'rfq',
    inquiry_id: 'inquiry',
    route_segment_id: 'sea',
    title: 'Sea',
    responsible_subject: 'author',
    status: 'ready',
    quotes: [
      {
        id: 'quote',
        title: 'Direct',
        supplier_id: 'supplier',
        valid_until: isoDate(date),
        lines: [
          {
            id: 'line',
            label_id: 'freight',
            unit: 'container',
            quantity_milli: 1000,
            price: { price_minor: 10000, currency: 'RUB', price_mode: 'net', vat_mode: 'exempt' },
          },
        ],
      },
    ],
  },
};
const quote = rfq.input.quotes[0];
const position = quote.lines[0];

function counted<T>(values: T[]) {
  let reads = 0;
  const items = new Proxy(values, {
    get(target, key, receiver) {
      if (typeof key === 'string' && /^\d+$/.test(key)) reads++;
      return Reflect.get(target, key, receiver);
    },
  });
  return { items, reads: () => reads };
}

it('reads each catalog once and checks the route once for repeated sources', () => {
  const ids = Array.from({ length: 31 }, (_, i) => String(i));
  const positions = counted([...ids.map((id) => ({ ...position, id })), position]);
  const quotes = counted([
    ...ids.map((id) => ({ ...quote, id, lines: [] })),
    { ...quote, lines: positions.items },
  ]);
  let routeReads = 0;
  const newer = {
    ...rfq,
    revision: 2,
    input: { ...rfq.input, quotes: quotes.items },
    get route_segment() {
      routeReads++;
      return rfq.route_segment;
    },
  };
  const requests = counted([
    ...ids.map((id) => ({ ...rfq, input: { ...rfq.input, id, quotes: [] } })),
    newer,
  ]);
  const lines = Array.from({ length: 64 }, () => quotationLines(rfq, quote)[0]);
  const updates = quotationUpdates(lines, requests.items, date, [rfq.route_segment]);
  expect(updates).toHaveLength(64);
  expect(updates.every((update) => update.replacement !== undefined)).toBe(true);
  expect([requests.reads(), quotes.reads(), positions.reads()]).toEqual([32, 32, 32]);
  expect(routeReads).toBe(1);
});

it('keeps the first match at every level and scopes repeated IDs to their parent', () => {
  const alternate = { ...position, price: { ...position.price, price_minor: 20000 } };
  const first = { ...quote, lines: [position, alternate] };
  const duplicate = { ...quote, lines: [alternate] };
  const other = { ...duplicate, id: 'other' };
  const current = {
    ...rfq,
    revision: 2,
    input: { ...rfq.input, quotes: [first, duplicate, other] },
  };
  const second = {
    ...rfq,
    revision: 3,
    input: { ...rfq.input, id: 'second', quotes: [duplicate] },
  };
  const lines = [
    ...quotationLines(rfq, other),
    ...quotationLines(rfq, quote),
    ...quotationLines({ ...second, revision: 1 }, duplicate),
  ];
  const updates = quotationUpdates(lines, [current, { ...current, revision: 4 }, second], date);
  expect(updates.map((update) => update.line)).toEqual(lines);
  expect(updates[1].rfq).toBe(current);
  expect(updates[1].quote).toBe(first);
  expect(updates.map((update) => update.replacement?.purchase?.price_minor)).toEqual([
    20000, 10000, 20000,
  ]);
});

it('skips missing requests and old revisions but retains missing quotes and positions', () => {
  const [line] = quotationLines(rfq, quote);
  const source = line.quote_source!;
  const missingQuote = { ...line, quote_source: { ...source, quote_id: 'missing' } };
  const missingPosition = { ...line, quote_source: { ...source, line_id: 'missing' } };
  const lines = [
    { ...line, quote_source: undefined },
    { ...line, quote_source: { ...source, rfq_id: 'missing' } },
    missingQuote,
    { ...line, quote_source: { ...source, revision: 2 } },
    { ...line, quote_source: { ...source, revision: 3 } },
    missingPosition,
  ];
  const updates = quotationUpdates(lines, [{ ...rfq, revision: 2 }], date);
  expect(updates.map((update) => update.line)).toEqual([missingQuote, missingPosition]);
  expect(updates.map((update) => update.quote)).toEqual([undefined, quote]);
  expect(updates.map((update) => update.replacement)).toEqual([undefined, undefined]);
  expect(quotationUpdates([line], [rfq, { ...rfq, revision: 2 }], date)).toEqual([]);
});

it('keeps the update but only offers a replacement for a ready request', () => {
  const lines = quotationLines(rfq, quote);
  const newer = structuredClone(rfq);
  newer.revision = 2;
  const segments = [rfq.route_segment];
  const ready = quotationUpdates(lines, [newer], date, segments);
  expect(ready.map((update) => update.line)).toEqual(lines);
  expect(ready[0].replacement?.quote_source?.revision).toBe(2);

  newer.input.status = 'in_progress';
  const unready = quotationUpdates(lines, [newer], date, segments);
  expect(unready.map((update) => update.line)).toEqual(lines);
  expect(unready[0].replacement).toBeUndefined();
});

it('accepts quotes through their expiration date and quotes without a deadline', () => {
  const lines = quotationLines(rfq, quote);
  const newer = structuredClone(rfq);
  newer.revision = 2;
  const currentQuote = newer.input.quotes[0];
  const segments = [rfq.route_segment];

  currentQuote.valid_until = isoDate('2026-11-21');
  const expired = quotationUpdates(lines, [newer], date, segments);
  expect(expired.map((update) => update.line)).toEqual(lines);
  expect(expired[0].replacement).toBeUndefined();

  currentQuote.valid_until = isoDate('2026-11-22');
  const lastDay = quotationUpdates(lines, [newer], date, segments);
  expect(lastDay.map((update) => update.line)).toEqual(lines);
  expect(lastDay[0].replacement?.quote_source?.revision).toBe(2);

  delete currentQuote.valid_until;
  const unlimited = quotationUpdates(lines, [newer], date, segments);
  expect(unlimited.map((update) => update.line)).toEqual(lines);
  expect(unlimited[0].replacement?.quote_source?.revision).toBe(2);
});

it('rechecks changed route details on the next call and caches an unavailable route', () => {
  const lines = [...quotationLines(rfq, quote), ...quotationLines(rfq, quote)];
  let routeReads = 0;
  const newer = {
    ...rfq,
    revision: 2,
    get route_segment() {
      routeReads++;
      return rfq.route_segment;
    },
  };
  const segments = [{ ...rfq.route_segment }];
  const initial = quotationUpdates(lines, [newer], date, segments);
  expect(initial.map((update) => update.replacement?.purchase?.price_minor)).toEqual([
    10000, 10000,
  ]);
  expect(routeReads).toBe(1);
  segments[0] = { ...segments[0], sea: { eta: isoDate('2026-12-25') } };
  const changed = quotationUpdates(lines, [newer], date, segments);
  expect(changed.map((update) => update.replacement)).toEqual([undefined, undefined]);
  expect(routeReads).toBe(2);

  const removed = quotationUpdates(lines, [newer], date, []);
  expect(removed.map((update) => update.line)).toEqual(lines);
  expect(removed.map((update) => update.replacement)).toEqual([undefined, undefined]);
});
