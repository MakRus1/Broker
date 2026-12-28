import { expect, it } from 'vitest';
import type { Rfq, RfqQuote } from '../../../shared/api/bff';
import { isoDate } from '../../../shared/dates/calendar';
import { quotationLines } from './quotationImport';
import { quotationUpdates } from './quotationUpdates';

const date = '2026-11-22';
const originalQuote: RfqQuote = {
  id: 'quote',
  title: 'Котировка',
  supplier_id: 'supplier',
  lines: [
    {
      id: 'line',
      label_id: 'freight',
      unit: 'container',
      quantity_milli: 1000,
      price: { price_minor: 10000, currency: 'RUB', price_mode: 'net', vat_mode: 'exempt' },
    },
  ],
};
const originalRfq: Rfq = {
  revision: 1,
  inquiry_number: 'ENQ',
  route_segment: { id: 'sea', type: 'sea' },
  input: {
    id: 'rfq',
    inquiry_id: 'inquiry',
    route_segment_id: 'sea',
    title: 'Морская перевозка',
    responsible_subject: 'author',
    status: 'ready',
    quotes: [originalQuote],
  },
};

it.each([
  { scenario: 'срок котировки истёк', ready: true, validUntil: '2026-11-21' },
  { scenario: 'запрос ещё не готов', ready: false, validUntil: date },
])('сохраняет обновления без чтения позиций, когда $scenario', ({ ready, validUntil }) => {
  const lines = [
    ...quotationLines(originalRfq, originalQuote),
    ...quotationLines(originalRfq, originalQuote),
  ];
  let reads = 0;
  const quote: RfqQuote = {
    ...originalQuote,
    valid_until: isoDate(validUntil),
    get lines() {
      reads++;
      return originalQuote.lines;
    },
  };
  const rfq: Rfq = {
    ...originalRfq,
    revision: 2,
    input: { ...originalRfq.input, status: ready ? 'ready' : 'in_progress', quotes: [quote] },
  };

  const updates = quotationUpdates(lines, [rfq], date, [rfq.route_segment]);

  expect(reads).toBe(0);
  expect(updates).toHaveLength(lines.length);
  updates.forEach((update, index) => {
    expect(update.line).toBe(lines[index]);
    expect(update.rfq).toBe(rfq);
    expect(update.quote).toBe(quote);
    expect(update.replacement).toBeUndefined();
  });
});
