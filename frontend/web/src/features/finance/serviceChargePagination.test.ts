import { describe, expect, it } from 'vitest';
import { appendServiceCharges, replaceServiceChargeInvoices } from './serviceChargePagination';

describe('service charge pagination', () => {
  it('reads each identifier at most once when merging disjoint lists', () => {
    let chargeIdReads = 0;
    let invoiceChargeIdReads = 0;
    const makeRows = (prefix: string, length: number) =>
      Array.from({ length }, (_, index) => ({
        get id() {
          chargeIdReads += 1;
          return `${prefix}-${index}`;
        },
        get service_charge_id() {
          invoiceChargeIdReads += 1;
          return `${prefix}-${index}`;
        },
      }));
    const loaded = makeRows('loaded', 128);
    const page = makeRows('page', 50);
    const total = loaded.length + page.length;

    expect(appendServiceCharges(loaded, page)).toHaveLength(total);
    expect(chargeIdReads).toBeLessThanOrEqual(total);
    expect(replaceServiceChargeInvoices(loaded, page)).toHaveLength(total);
    expect(invoiceChargeIdReads).toBeLessThanOrEqual(total);
  });

  it('excludes loaded charge IDs and keeps the order and repeats of new charge IDs', () => {
    const loaded: readonly { readonly id: string; readonly name: string }[] = Object.freeze([
      Object.freeze({ id: 'existing', name: 'first' }),
      Object.freeze({ id: 'existing', name: 'second' }),
    ]);
    const page = Object.freeze([
      Object.freeze({ id: 'new', name: 'third' }),
      Object.freeze({ id: 'existing', name: 'excluded' }),
      Object.freeze({ id: 'another', name: 'fourth' }),
      Object.freeze({ id: 'new', name: 'fifth' }),
    ]);

    expect(appendServiceCharges(loaded, page)).toEqual([...loaded, page[0], page[2], page[3]]);
    expect(appendServiceCharges(loaded, [])).toEqual(loaded);
    expect(appendServiceCharges([], page)).toEqual(page);
  });

  it('replaces all matching invoices and preserves the order and repeats of the page', () => {
    type Invoice = Readonly<{ service_charge_id: string; number: string }>;
    const loaded: readonly Invoice[] = Object.freeze([
      Object.freeze({ service_charge_id: 'keep-first', number: '1' }),
      Object.freeze({ service_charge_id: 'replace', number: '2' }),
      Object.freeze({ service_charge_id: 'keep-second', number: '3' }),
      Object.freeze({ service_charge_id: 'replace', number: '4' }),
    ]);
    const page = Object.freeze([
      Object.freeze({ service_charge_id: 'replace', number: '5' }),
      Object.freeze({ service_charge_id: 'new', number: '6' }),
      Object.freeze({ service_charge_id: 'replace', number: '7' }),
    ]);

    expect(replaceServiceChargeInvoices(loaded, page)).toEqual([loaded[0], loaded[2], ...page]);
    expect(replaceServiceChargeInvoices(loaded, [])).toEqual(loaded);
    expect(replaceServiceChargeInvoices([], page)).toEqual(page);
  });
});
