import { expect, it } from 'vitest';
import type { ProposalLine } from '../../shared/api/bff';
import { salePriceForMarkup } from './proposalSalesCalculation';

const line: ProposalLine = {
  id: 'freight',
  label_id: 'freight',
  unit: 'container',
  quantity_milli: 1500,
  purchase: { price_minor: 101, currency: 'RUB', price_mode: 'net', vat_mode: 'exempt' },
  sale: {
    price_minor: 200,
    currency: 'RUB',
    price_mode: 'gross',
    vat_mode: 'rate',
    vat_rate_basis_points: 2200,
  },
};

it('не читает продажу при отсутствии закупки', () => {
  let saleReads = 0;
  const tracked: ProposalLine = {
    ...line,
    purchase: undefined,
    get sale() {
      saleReads += 1;
      return line.sale;
    },
  };
  const result = salePriceForMarkup(tracked, 2000);
  const readsAfterCalculation = saleReads;
  expect(readsAfterCalculation).toBe(0);
  expect(result).toBeUndefined();
});

it('сохраняет округление, параметры продажи и исходные данные', () => {
  const input: ProposalLine = {
    ...line,
    purchase: { ...line.purchase! },
    sale: { ...line.sale },
  };
  const original = { ...input, purchase: { ...input.purchase! }, sale: { ...input.sale } };
  const result = salePriceForMarkup(input, 2000);
  expect(result).toEqual({ ...original.sale, price_minor: 148 });
  expect(input).toEqual(original);
});

it('не рассчитывает цену при разных валютах или нулевой закупке', () => {
  const differentCurrency: ProposalLine = {
    ...line,
    sale: { ...line.sale, currency: 'USD' },
  };
  const zeroPurchase: ProposalLine = {
    ...line,
    purchase: { ...line.purchase!, price_minor: 0 },
  };
  const originalDifferent = {
    ...differentCurrency,
    purchase: { ...differentCurrency.purchase! },
    sale: { ...differentCurrency.sale },
  };
  const originalZero = {
    ...zeroPurchase,
    purchase: { ...zeroPurchase.purchase! },
    sale: { ...zeroPurchase.sale },
  };
  expect(salePriceForMarkup(differentCurrency, 2000)).toBeUndefined();
  expect(salePriceForMarkup(zeroPurchase, 2000)).toBeUndefined();
  expect(differentCurrency).toEqual(originalDifferent);
  expect(zeroPurchase).toEqual(originalZero);
});
