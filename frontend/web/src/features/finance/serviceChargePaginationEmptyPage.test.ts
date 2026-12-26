import { describe, expect, it } from 'vitest';
import { appendServiceCharges, replaceServiceChargeInvoices } from './serviceChargePagination';

describe('empty service charge pages', () => {
  it('copies loaded charges without reading identifiers', () => {
    let reads = 0;
    const first = Object.freeze({
      get id() {
        reads += 1;
        return 'first';
      },
    });
    const second = Object.freeze({
      get id() {
        reads += 1;
        return 'second';
      },
    });
    const loaded = Object.freeze([first, second]);
    const page: readonly (typeof first)[] = Object.freeze([]);

    const result = appendServiceCharges(loaded, page);

    expect(result).not.toBe(loaded);
    expect(result).toHaveLength(2);
    expect(result[0]).toBe(first);
    expect(result[1]).toBe(second);
    expect(reads).toBe(0);
    expect(page).toHaveLength(0);
  });

  it('copies loaded invoices without reading charge identifiers', () => {
    let reads = 0;
    const first = Object.freeze({
      get service_charge_id() {
        reads += 1;
        return 'same';
      },
    });
    const second = Object.freeze({
      get service_charge_id() {
        reads += 1;
        return 'same';
      },
    });
    const loaded = Object.freeze([first, second]);
    const page: readonly (typeof first)[] = Object.freeze([]);

    const result = replaceServiceChargeInvoices(loaded, page);

    expect(result).not.toBe(loaded);
    expect(result).toHaveLength(2);
    expect(result[0]).toBe(first);
    expect(result[1]).toBe(second);
    expect(reads).toBe(0);
    expect(page).toHaveLength(0);
  });

  it('preserves references and inputs when merging nonempty pages', () => {
    const existing = Object.freeze({ id: 'existing' });
    const added = Object.freeze({ id: 'new' });
    const duplicate = Object.freeze({ id: 'existing' });
    const repeated = Object.freeze({ id: 'new' });
    const charges = Object.freeze([existing]);
    const chargePage = Object.freeze([added, duplicate, repeated]);
    const merged = appendServiceCharges(charges, chargePage);

    expect(merged).toHaveLength(3);
    expect(merged[0]).toBe(existing);
    expect(merged[1]).toBe(added);
    expect(merged[2]).toBe(repeated);
    expect(charges).toEqual([existing]);
    expect(chargePage).toEqual([added, duplicate, repeated]);

    const kept = Object.freeze({ service_charge_id: 'keep' });
    const replaced = Object.freeze({ service_charge_id: 'replace' });
    const invoiceOne = Object.freeze({ service_charge_id: 'replace' });
    const invoiceTwo = Object.freeze({ service_charge_id: 'replace' });
    const invoices = Object.freeze([replaced, kept, replaced]);
    const invoicePage = Object.freeze([invoiceOne, invoiceTwo]);
    const mergedInvoices = replaceServiceChargeInvoices(invoices, invoicePage);

    expect(mergedInvoices).toHaveLength(3);
    expect(mergedInvoices[0]).toBe(kept);
    expect(mergedInvoices[1]).toBe(invoiceOne);
    expect(mergedInvoices[2]).toBe(invoiceTwo);
    expect(invoices).toEqual([replaced, kept, replaced]);
    expect(invoicePage).toEqual([invoiceOne, invoiceTwo]);
  });
});
