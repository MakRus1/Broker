import { describe, expect, it } from 'vitest';
import { appendServiceCharges, replaceServiceChargeInvoices } from './serviceChargePagination';

describe('first page of service charges and invoices', () => {
  it('copies charges without reading identifiers and preserves references and repeats', () => {
    let reads = 0;
    const first = Object.freeze({
      get id() {
        reads += 1;
        return 'same';
      },
    });
    const second = Object.freeze({
      get id() {
        reads += 1;
        return 'same';
      },
    });
    const loaded: readonly (typeof first)[] = Object.freeze([]);
    const page = Object.freeze([first, second, first]);

    const result = appendServiceCharges(loaded, page);

    expect(reads).toBe(0);
    expect(result).not.toBe(page);
    expect(result).not.toBe(loaded);
    expect(result).toHaveLength(3);
    expect(result[0]).toBe(first);
    expect(result[1]).toBe(second);
    expect(result[2]).toBe(first);
    expect(page).toHaveLength(3);
    expect(loaded).toHaveLength(0);
  });

  it('copies invoices without reading service identifiers and preserves references and repeats', () => {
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
    const loaded: readonly (typeof first)[] = Object.freeze([]);
    const page = Object.freeze([first, second, first]);

    const result = replaceServiceChargeInvoices(loaded, page);

    expect(reads).toBe(0);
    expect(result).not.toBe(page);
    expect(result).not.toBe(loaded);
    expect(result).toHaveLength(3);
    expect(result[0]).toBe(first);
    expect(result[1]).toBe(second);
    expect(result[2]).toBe(first);
    expect(page).toHaveLength(3);
    expect(loaded).toHaveLength(0);
  });

  it('keeps existing merge behavior without changing either input', () => {
    const oldCharge = Object.freeze({ id: 'existing' });
    const newCharge = Object.freeze({ id: 'new' });
    const charges = Object.freeze([oldCharge]);
    const chargePage = Object.freeze([oldCharge, newCharge, newCharge]);
    const merged = appendServiceCharges(charges, chargePage);

    expect(merged).toEqual([oldCharge, newCharge, newCharge]);
    expect(charges).toEqual([oldCharge]);
    expect(chargePage).toEqual([oldCharge, newCharge, newCharge]);

    const kept = Object.freeze({ service_charge_id: 'keep' });
    const replaced = Object.freeze({ service_charge_id: 'replace' });
    const firstNew = Object.freeze({ service_charge_id: 'replace' });
    const secondNew = Object.freeze({ service_charge_id: 'replace' });
    const invoices = Object.freeze([kept, replaced, replaced]);
    const invoicePage = Object.freeze([firstNew, secondNew]);
    const result = replaceServiceChargeInvoices(invoices, invoicePage);

    expect(result).toHaveLength(3);
    expect(result[0]).toBe(kept);
    expect(result[1]).toBe(firstNew);
    expect(result[2]).toBe(secondNew);
    expect(invoices).toEqual([kept, replaced, replaced]);
    expect(invoicePage).toEqual([firstNew, secondNew]);
  });
});
