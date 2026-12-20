import type { ProposalPrice } from '../../shared/api/bff';

function roundDiv(value: bigint, divisor: bigint): bigint {
  return (value + divisor / 2n) / divisor;
}

export function proposalAmounts(quantity: number, price: ProposalPrice) {
  const amount = roundDiv(BigInt(quantity) * BigInt(price.price_minor), 1000n);
  const rate = price.vat_mode === 'exempt' ? 0n : BigInt(price.vat_rate_basis_points ?? 0);
  const divisor = price.price_mode === 'gross' ? 10000n + rate : 10000n;
  const vat = roundDiv(amount * rate, divisor);
  const net = price.price_mode === 'gross' ? amount - vat : amount;
  return { net, vat, total: net + vat };
}
