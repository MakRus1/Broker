import { describe, expect, it } from 'vitest';
import { proposalMargin } from './proposals';

describe('proposalMargin', () => {
  it.each([
    [10000, 10001, '0.0%'],
    [10000, 9999, '0.0%'],
    [10000, 10000, '0.0%'],
    [10000, 10006, '-0.1%'],
    [10000, 9876, '1.2%'],
    [10000, 9874, '1.3%'],
    [0, 100, '—'],
  ])('formats sale %i and purchase %i as %s', (sale, purchase, expected) => {
    expect(
      proposalMargin({
        currency: 'RUB',
        sale: { net_minor: sale, vat_minor: 0, total_minor: sale },
        purchase: { net_minor: purchase, vat_minor: 0, total_minor: purchase },
      }),
    ).toBe(expected);
  });
});
