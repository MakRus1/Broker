import { expect, it } from 'vitest';
import type { ProposalLine } from '../../../shared/api/bff';
import { replaceQuotedServices } from './quotationImport';

it('не читает ключи ручных услуг и сохраняет порядок при замене котировок', () => {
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
  let segmentReads = 0;
  let labelReads = 0;
  const manual: ProposalLine = {
    ...quoted,
    id: 'manual',
    quote_source: undefined,
    get route_segment_id() {
      segmentReads += 1;
      return 'sea';
    },
    get label_id() {
      labelReads += 1;
      return 'freight';
    },
  };
  const replacement: ProposalLine = {
    ...quoted,
    id: 'new',
    supplier_id: 'new-supplier',
    purchase: { ...price, price_minor: 15000 },
    sale: { ...price, price_minor: 15000 },
    quote_source: { rfq_id: 'request', revision: 2, quote_id: 'new-quote', line_id: 'line' },
  };
  const additional: ProposalLine = { ...replacement, id: 'additional', label_id: 'handling' };
  const unmatched: ProposalLine = { ...quoted, id: 'unmatched', label_id: 'other' };

  const result = replaceQuotedServices(
    [manual, quoted, unmatched, { ...quoted, id: 'duplicate' }, manual],
    [replacement, additional],
  );

  expect(segmentReads).toBe(0);
  expect(labelReads).toBe(0);
  expect(result).toHaveLength(5);
  expect(result[0]).toBe(manual);
  expect(result[1]).toMatchObject({
    id: 'old',
    supplier_id: 'new-supplier',
    purchase: { price_minor: 15000 },
    sale: { price_minor: 25000 },
    quote_source: { revision: 2 },
  });
  expect(result[2]).toBe(unmatched);
  expect(result[3]).toBe(manual);
  expect(result[4]).toBe(additional);
});
