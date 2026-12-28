import type { ProposalInput, ProposalTotal, Proposal } from '../../shared/api/bff';
// Черновик предложения в форме: дату расчёта можно стереть, при сохранении она обязательна.
export type ProposalDraft = Omit<ProposalInput, 'calculation_date'> & {
  calculation_date?: ProposalInput['calculation_date'];
};
export function proposalMargin(total: ProposalTotal): string {
  const sale = total.sale.net_minor;
  const purchase = total.purchase.net_minor;
  if (!sale) return '—';
  if (sale > 0 && Number.isSafeInteger(sale) && Number.isSafeInteger(purchase)) {
    // Считаем десятые доли процента точно, округляя половину от нуля.
    const denominator = BigInt(sale);
    const difference = denominator - BigInt(purchase);
    const magnitude = difference < 0n ? -difference : difference;
    const tenths = (magnitude * 1000n + denominator / 2n) / denominator;
    const sign = difference < 0n && tenths !== 0n ? '-' : '';
    return `${sign}${tenths / 10n}.${tenths % 10n}%`;
  }
  const margin = (((sale - purchase) / sale) * 100).toFixed(1);
  return `${margin === '-0.0' ? '0.0' : margin}%`;
}
export function copyProposal(value: Proposal): ProposalInput {
  return { ...structuredClone(value.input), id: crypto.randomUUID() };
}
