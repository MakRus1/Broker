import { expect, it } from 'vitest';
import type { Rfq } from '../../../shared/api/bff';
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

it('не читает запросы для пустого списка и ручных строк', () => {
  let reads = 0;
  const request: Rfq = {
    ...rfq,
    get input() {
      reads++;
      return rfq.input;
    },
  };
  const line = quotationLines(rfq, rfq.input.quotes[0])[0];
  const manual = { ...line, quote_source: undefined };

  expect(quotationUpdates([], [request], date)).toEqual([]);
  expect(quotationUpdates([manual, manual], [request], date)).toEqual([]);
  expect(reads).toBe(0);
});

it('сохраняет порядок, первую совпавшую заявку и проверку замены', () => {
  const line = quotationLines(rfq, rfq.input.quotes[0])[0];
  const manual = { ...line, quote_source: undefined };
  const first: Rfq = { ...rfq, revision: 2 };
  const duplicate: Rfq = { ...rfq, revision: 3 };
  const unavailable: Rfq = {
    ...rfq,
    revision: 2,
    input: { ...rfq.input, id: 'unavailable', status: 'in_progress' },
  };
  const unavailableLine = {
    ...line,
    quote_source: { ...line.quote_source!, rfq_id: 'unavailable' },
  };
  const currentLine = { ...line, quote_source: { ...line.quote_source!, revision: 2 } };
  const updates = quotationUpdates(
    [manual, unavailableLine, currentLine, line, manual],
    [first, duplicate, unavailable],
    date,
  );

  expect(updates.map((update) => update.line)).toEqual([unavailableLine, line]);
  expect(updates[0].replacement).toBeUndefined();
  expect(updates[1].rfq).toBe(first);
  expect(updates[1].replacement?.quote_source?.revision).toBe(2);
});
