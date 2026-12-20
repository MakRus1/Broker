import { it, expect } from 'vitest';
import { proposalAmounts } from './proposalAmounts';

const exempt = { currency: 'RUB', price_minor: 1, price_mode: 'net', vat_mode: 'exempt' } as const;
const net = { ...exempt, price_minor: 100, vat_mode: 'rate', vat_rate_basis_points: 2000 } as const;
const gross = { ...net, price_minor: 120, price_mode: 'gross' } as const;

it('Фиксирует существующее поведение', () => {
  expect(proposalAmounts(499, exempt).total).toBe(0n);
  expect(proposalAmounts(500, exempt).total).toBe(1n);
  expect(proposalAmounts(1000, gross)).toEqual({ net: 100n, vat: 20n, total: 120n });
  expect(proposalAmounts(1000, net)).toEqual({ net: 100n, vat: 20n, total: 120n });
  expect(proposalAmounts(1000, { ...net, price_minor: 3 }).vat).toBe(1n);
});
