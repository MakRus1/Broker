import { expect, it } from 'vitest';
import type { ProposalLine } from '../../shared/api/bff';
import { salePriceForMarkup } from './proposalSalesCalculation';

const line: ProposalLine = {
  id: 'freight',
  label_id: 'freight',
  unit: 'container',
  quantity_milli: 1500,
  purchase: { price_minor: 101, currency: 'RUB', price_mode: 'net', vat_mode: 'exempt' },
  sale: { price_minor: 200, currency: 'RUB', price_mode: 'net', vat_mode: 'exempt' },
};

it('отклоняет недопустимую наценку до чтения цен', () => {
  for (const markup of [0.5, Number.MAX_SAFE_INTEGER + 1, NaN, Infinity, -Infinity, -10001]) {
    let saleReads = 0;
    let purchaseReads = 0;
    const tracked: ProposalLine = {
      ...line,
      get sale() {
        saleReads += 1;
        return line.sale;
      },
      get purchase() {
        purchaseReads += 1;
        return line.purchase;
      },
    };
    expect(salePriceForMarkup(tracked, markup)).toBeUndefined();
    expect(saleReads).toBe(0);
    expect(purchaseReads).toBe(0);
  }
});

it('сохраняет границу, округление и ограничения валюты и цены', () => {
  expect(salePriceForMarkup(line, -10000)?.price_minor).toBe(0);
  expect(salePriceForMarkup(line, 500)?.price_minor).toBe(107);
  expect(salePriceForMarkup(line, 2000)?.price_minor).toBe(121);
  expect(
    salePriceForMarkup({ ...line, sale: { ...line.sale, currency: 'USD' } }, 2000),
  ).toBeUndefined();
  const usd = {
    ...line,
    purchase: { ...line.purchase!, currency: 'USD' },
    sale: { ...line.sale, currency: 'USD' },
  };
  expect(salePriceForMarkup(usd, 2000)?.price_minor).toBe(121);
  expect(salePriceForMarkup(line, 10000000000)).toBeUndefined();
});
