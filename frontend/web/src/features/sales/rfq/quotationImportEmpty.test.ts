import { expect, it } from 'vitest';
import type { ProposalLine } from '../../../shared/api/bff';
import { replaceQuotedServices } from './quotationImport';

const price = {
  price_minor: 10000,
  currency: 'USD',
  price_mode: 'net' as const,
  vat_mode: 'exempt' as const,
};

const quoted: ProposalLine = {
  id: 'old',
  label_id: 'freight',
  unit: 'container',
  quantity_milli: 1000,
  supplier_id: 'old-supplier',
  route_segment_id: 'sea',
  purchase: { ...price },
  sale: { ...price, price_minor: 25000 },
  quote_source: { rfq_id: 'request', revision: 1, quote_id: 'old-quote', line_id: 'line' },
};

it('при пустом импорте копирует массив без чтения полей услуг', () => {
  let reads = 0;
  const trackReads = (line: ProposalLine): ProposalLine =>
    new Proxy(line, {
      get(target, property, receiver) {
        reads += 1;
        return Reflect.get(target, property, receiver);
      },
    });
  const first = trackReads(quoted);
  const second = trackReads({ ...quoted, id: 'manual', quote_source: undefined });
  const existing = [first, second, first];

  const result = replaceQuotedServices(existing, []);
  // Vitest может сам читать поля объектов при проверке массива.
  const readsDuringImport = reads;

  expect(readsDuringImport).toBe(0);
  expect(result).not.toBe(existing);
  expect(result).toHaveLength(3);
  expect(result[0]).toBe(first);
  expect(result[1]).toBe(second);
  expect(result[2]).toBe(first);
});

it('сохраняет ручную услугу и клиентскую цену при непустом импорте', () => {
  const manual: ProposalLine = { ...quoted, id: 'manual', quote_source: undefined };
  const replacement: ProposalLine = {
    ...quoted,
    id: 'new',
    supplier_id: 'new-supplier',
    purchase: { ...price, price_minor: 15000 },
    sale: { ...price, price_minor: 15000 },
    quote_source: { rfq_id: 'request', revision: 2, quote_id: 'new-quote', line_id: 'line' },
  };
  const additional: ProposalLine = { ...replacement, id: 'additional', label_id: 'handling' };

  const result = replaceQuotedServices([manual, quoted], [replacement, additional]);

  expect(result).toHaveLength(3);
  expect(result[0]).toBe(manual);
  expect(result[1]).toMatchObject({
    id: 'old',
    supplier_id: 'new-supplier',
    purchase: { price_minor: 15000 },
    sale: { price_minor: 25000 },
    quote_source: { revision: 2 },
  });
  expect(result[2]).toBe(additional);
});
